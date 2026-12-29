// Propósito: suite de contrato compartida del RPC sync_pull; corre los mismos casos contra el servidor falso y contra el SQL real local (cursor por tabla, límite, orden por revisión, tombstones, actualización y cursores inválidos).
// Cubre: F150 U5 (S5, S3, diseño §3.5, §4.4, §8 fila U5) · Ejecutar: npx vitest run tests/integracion/sincronizacion/syncPushContract.test.ts
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import type { SyncPushRow } from '@/domain/sync'
import type { SyncPullRow } from '@/domain/syncPull'
import type { ContractBackend } from './syncPushContract'

const pastIso = (offsetMs: number): string => new Date(Date.now() - offsetMs).toISOString()

const makeUid = (): string => randomUUID()

const makeWorkout = (
  uid: string,
  notes: string,
  clientUpdatedAt: string,
  overrides: Partial<SyncPushRow> = {},
): SyncPushRow => ({
  table: 'workouts',
  record_key: uid,
  uid,
  data: { uid, localDate: '2026-12-22', notes },
  deleted: false,
  client_updated_at: clientUpdatedAt,
  device: 'contract-pull',
  send_id: randomUUID(),
  ...overrides,
})

const makeWeight = (localDate: string, weightKg: number, clientUpdatedAt: string): SyncPushRow => ({
  table: 'bodyWeight',
  record_key: localDate,
  data: { localDate, weightKg },
  deleted: false,
  client_updated_at: clientUpdatedAt,
  device: 'contract-pull',
  send_id: randomUUID(),
})

const pullRows = async (
  backend: ContractBackend,
  cursors: Record<string, number>,
  limit = 500,
): Promise<SyncPullRow[]> => {
  const outcome = await backend.pull(cursors, limit)
  expect(outcome.ok).toBe(true)
  return outcome.ok ? outcome.rows : []
}

export const runSyncPullContract = (label: string, makeBackend: () => Promise<ContractBackend>): void => {
  describe(`contrato sync_pull · ${label}`, () => {
    let backend: ContractBackend
    beforeAll(async () => {
      backend = await makeBackend()
    })

    it('una cuenta vacía devuelve una página vacía', async () => {
      expect(await pullRows(backend, {})).toEqual([])
    }, 30_000)

    it('respeta el cursor por tabla, la tabla ausente se lee desde 0 y el orden es por revisión', async () => {
      const w1 = makeUid()
      const w2 = makeUid()
      const seeded = await backend.push([
        makeWeight('2031-01-01', 80, pastIso(120_000)),
        makeWorkout(w1, 'w1', pastIso(110_000)),
        makeWeight('2031-01-02', 79.5, pastIso(100_000)),
        makeWorkout(w2, 'w2', pastIso(90_000)),
      ])
      expect(seeded.ok && seeded.results.map((r) => r.status)).toEqual([
        'applied',
        'applied',
        'applied',
        'applied',
      ])
      const all = await pullRows(backend, {})
      expect(all.map((r) => `${r.table_name}:${r.record_key}`)).toEqual([
        `bodyWeight:2031-01-01`,
        `workouts:${w1}`,
        `bodyWeight:2031-01-02`,
        `workouts:${w2}`,
      ])
      const revisions = all.map((r) => Number(r.revision))
      expect(revisions.every((rev, i) => i === 0 || rev > revisions[i - 1])).toBe(true)

      const w1Rev = Number(all.find((r) => r.record_key === w1)?.revision)
      const afterW1 = await pullRows(backend, { workouts: w1Rev })
      expect(afterW1.map((r) => `${r.table_name}:${r.record_key}`)).toEqual([
        `bodyWeight:2031-01-01`,
        `bodyWeight:2031-01-02`,
        `workouts:${w2}`,
      ])

      const maxAll = Math.max(...revisions)
      expect(await pullRows(backend, { bodyWeight: maxAll, workouts: maxAll })).toEqual([])
      expect(
        (await pullRows(backend, { workouts: Number(all[1].revision) - 1 })).map((r) => r.record_key),
      ).toContain(w1)

      const fromMaybeInvalid = await pullRows(backend, { workouts: 'abc' as unknown as number })
      expect(fromMaybeInvalid).toHaveLength(4)
      const fromZeroString = await pullRows(backend, { workouts: '' as unknown as number })
      expect(fromZeroString).toHaveLength(4)
    }, 30_000)

    it('respeta el límite (mínimo 1) y no devuelve filas anteriores o iguales al cursor', async () => {
      const rows = await pullRows(backend, {}, 2)
      expect(rows).toHaveLength(2)
      const one = await pullRows(backend, {}, 0)
      expect(one).toHaveLength(1)
      const first = rows[0]
      const cursor = Number(first.revision)
      const after = await pullRows(backend, { [first.table_name]: cursor })
      expect(after.every((r) => r.table_name !== first.table_name || Number(r.revision) > cursor)).toBe(true)
      expect(after.some((r) => r.record_key === first.record_key && r.table_name === first.table_name)).toBe(false)
    }, 30_000)

    it('una actualización cambia la revisión y el pull posterior trae la versión nueva una vez', async () => {
      const uid = makeUid()
      const t1 = pastIso(60_000)
      const t2 = pastIso(30_000)
      const first = makeWorkout(uid, 'v1', t1, { send_id: 'pull-update-1' })
      expect((await backend.push([first])).ok).toBe(true)
      const before = (await pullRows(backend, {})).find((r) => r.record_key === uid)!
      const beforeRev = Number(before.revision)
      expect((before.data as Record<string, unknown>).notes).toBe('v1')

      const second = makeWorkout(uid, 'v2', t2, { send_id: 'pull-update-2' })
      expect((await backend.push([second])).ok).toBe(true)
      const changed = await pullRows(backend, { workouts: beforeRev })
      expect(changed.filter((r) => r.record_key === uid)).toHaveLength(1)
      const updated = changed.find((r) => r.record_key === uid)!
      expect(Number(updated.revision)).toBeGreaterThan(beforeRev)
      expect((updated.data as Record<string, unknown>).notes).toBe('v2')
    }, 30_000)

    it('dos pushes concurrentes del mismo usuario aplican ambos y el pull los entrega sin saltear revisiones', async () => {
      const d1 = '2031-03-01'
      const d2 = '2031-03-02'
      const [left, right] = await Promise.all([
        backend.push([makeWeight(d1, 80, pastIso(80_000))]),
        backend.push([makeWeight(d2, 81, pastIso(70_000))]),
      ])
      expect(left.ok && left.results).toEqual([{ index: 1, status: 'applied' }])
      expect(right.ok && right.results).toEqual([{ index: 1, status: 'applied' }])
      const all = await pullRows(backend, {})
      const keys = all.map((r) => `${r.table_name}:${r.record_key}`)
      expect(keys).toContain(`bodyWeight:${d1}`)
      expect(keys).toContain(`bodyWeight:${d2}`)
      const maxAll = Math.max(...all.map((r) => Number(r.revision)))
      expect(await pullRows(backend, { bodyWeight: maxAll, workouts: maxAll })).toEqual([])
    }, 30_000)

    it('devuelve tombstones con deleted, deleted_at y sin reescribir la fila', async () => {
      const uid = makeUid()
      const t1 = pastIso(50_000)
      const t2 = pastIso(20_000)
      expect((await backend.push([makeWorkout(uid, 'vivo', t1)])).ok).toBe(true)
      const before = (await pullRows(backend, {})).find((r) => r.record_key === uid)!
      const tomb = makeWorkout(uid, '', t2, {
        deleted: true,
        deleted_at: t2,
        data: {},
        send_id: 'pull-tomb-1',
      })
      expect((await backend.push([tomb])).ok).toBe(true)
      const rows = await pullRows(backend, { workouts: Number(before.revision) })
      const deleted = rows.find((r) => r.record_key === uid)!
      expect(deleted.deleted).toBe(true)
      expect(deleted.deleted_at).toBeTruthy()
      expect(Number(deleted.revision)).toBeGreaterThan(Number(before.revision))
    }, 30_000)
  })
}
