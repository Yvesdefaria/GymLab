// Propósito: suite de contrato compartida del RPC sync_push; corre los mismos casos contra el servidor falso y contra el SQL real local (LWW, validación, medidas jsonb, D1, tombstones, reintentos y concurrencia).
// Cubre: F150 U4 T2b (S6 D1, §3.3, §3.4, §7.3) · Ejecutar: npx vitest run tests/integracion/sincronizacion/syncPushContract.test.ts
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  SyncPushTransportError,
  type SyncPushResponse,
  type SyncPushResultRow,
  type SyncPushRow,
} from '@/domain/sync'
import type { SyncPullRow } from '@/domain/syncPull'
import type { FakeSyncServer } from './fakeSyncServer'

export interface ContractStoredRecord {
  table: string
  recordKey: string
  data: Record<string, unknown>
  deleted: boolean
  deletedAt: number | null
  clientUpdatedAt: number
  revision: number
}

export type ContractPushOutcome =
  | { ok: true; results: SyncPushResultRow[] }
  | { ok: false; kind: string; code: string }

export type ContractPullOutcome =
  | { ok: true; rows: SyncPullRow[] }
  | { ok: false; kind: string; code: string }

export interface ContractBackend {
  push(rows: SyncPushRow[]): Promise<ContractPushOutcome>
  pushRaw(rows: unknown): Promise<ContractPushOutcome>
  pull(cursors: Record<string, number>, limit?: number): Promise<ContractPullOutcome>
  record(table: string, recordKey: string): Promise<ContractStoredRecord | undefined>
}

const toOutcome = async (fn: () => Promise<SyncPushResponse>): Promise<ContractPushOutcome> => {
  try {
    const response = await fn()
    return { ok: true, results: response.results }
  } catch (error) {
    if (error instanceof SyncPushTransportError) {
      return { ok: false, kind: error.kind, code: error.code ?? error.kind }
    }
    throw error
  }
}

export const createFakeContractBackend = (server: FakeSyncServer): ContractBackend => {
  const userId = randomUUID()
  return {
    push: (rows) => toOutcome(async () => server.push(userId, rows)),
    pushRaw: (rows) => toOutcome(async () => server.push(userId, rows as SyncPushRow[])),
    async pull(cursors, limit = 500) {
      try {
        return { ok: true, rows: server.pull(userId, cursors, limit) }
      } catch (error) {
        if (error instanceof SyncPushTransportError) {
          return { ok: false, kind: error.kind, code: error.code ?? error.kind }
        }
        throw error
      }
    },
    async record(table, recordKey) {
      const stored = server.record(userId, table, recordKey)
      if (!stored) return undefined
      return {
        table: stored.table,
        recordKey: stored.recordKey,
        data: JSON.parse(JSON.stringify(stored.data)) as Record<string, unknown>,
        deleted: stored.deleted,
        deletedAt: stored.deletedAt,
        clientUpdatedAt: stored.clientUpdatedAt,
        revision: stored.revision,
      }
    },
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const pastIso = (offsetMs: number): string => new Date(Date.now() - offsetMs).toISOString()

const makeRow = (
  uid: string,
  notes: string,
  overrides: Partial<SyncPushRow> = {},
): SyncPushRow => ({
  table: 'workouts',
  record_key: uid,
  uid,
  data: { uid, localDate: '2026-12-22', notes },
  deleted: false,
  client_updated_at: pastIso(60_000),
  device: 'contract-device',
  send_id: randomUUID(),
  ...overrides,
})

const contractIt = (name: string, fn: () => Promise<void>): void => {
  it(name, fn, 30_000)
}

export const runSyncPushContract = (label: string, makeBackend: () => Promise<ContractBackend>): void => {
  describe(`contrato sync_push · ${label}`, () => {
    let backend: ContractBackend
    beforeAll(async () => {
      backend = await makeBackend()
    })

    contractIt('aplicado, stale, rechazado y revisión nueva solo al aplicar', async () => {
      const uid = randomUUID()
      const t1 = pastIso(120_000)
      const first = makeRow(uid, 'v1', { client_updated_at: t1 })
      const r1 = await backend.push([first])
      expect(r1.ok && r1.results).toEqual([{ index: 1, status: 'applied' }])
      const rec1 = await backend.record('workouts', uid)
      expect(rec1?.data.notes).toBe('v1')
      expect(rec1?.deleted).toBe(false)
      expect(typeof rec1?.revision).toBe('number')

      const replay = await backend.push([first])
      expect(replay.ok && replay.results).toEqual([{ index: 1, status: 'stale' }])
      const rec2 = await backend.record('workouts', uid)
      expect(rec2?.revision).toBe(rec1?.revision)

      const older = makeRow(uid, 'older', { client_updated_at: pastIso(180_000) })
      const rOld = await backend.push([older])
      expect(rOld.ok && rOld.results).toEqual([{ index: 1, status: 'stale' }])

      const newer = makeRow(uid, 'v2', { client_updated_at: pastIso(60_000) })
      const rNew = await backend.push([newer])
      expect(rNew.ok && rNew.results).toEqual([{ index: 1, status: 'applied' }])
      const rec3 = await backend.record('workouts', uid)
      expect(rec3?.data.notes).toBe('v2')
      expect(rec3?.revision).toBeGreaterThan(rec1?.revision ?? 0)
    })

    contractIt('LWW conserva microsegundos de los timestamps del dispositivo', async () => {
      const uid = randomUUID()
      const first = makeRow(uid, 'us1', {
        client_updated_at: '2020-01-01T00:00:00.123456Z',
      })
      expect((await backend.push([first])).ok).toBe(true)
      const second = makeRow(uid, 'us2', {
        client_updated_at: '2020-01-01T00:00:00.123789Z',
      })
      const result = await backend.push([second])
      expect(result.ok && result.results).toEqual([{ index: 1, status: 'applied' }])
      expect((await backend.record('workouts', uid))?.data.notes).toBe('us2')
    })

    contractIt('validación: rechazo por fila, booleanos y textos de Postgres, uuid y send_id', async () => {
      const uid = randomUUID()
      const base = makeRow(uid, 'val')
      const cases: Array<[SyncPushRow, string]> = [
        [{ ...base, table: 'notATable' } as SyncPushRow, 'unknown_table'],
        [{ ...base, data: 'no-es-objeto' as unknown as Record<string, unknown> }, 'invalid_data'],
        [Object.assign({}, base, { send_id: undefined }) as unknown as SyncPushRow, 'invalid_fields'],
        [{ ...base, deleted: 'nope' as unknown as boolean }, 'invalid_fields'],
        [{ ...base, record_key: 123 as unknown as string }, 'invalid_key'],
        [
          {
            ...base,
            table: 'meta',
            record_key: 'theme',
            uid: undefined,
            data: { key: 'theme', value: 'night' },
          } as SyncPushRow,
          'invalid_key',
        ],
      ]
      for (const [row, reason] of cases) {
        const outcome = await backend.push([row])
        expect(outcome.ok && outcome.results[0], reason).toEqual({
          index: 1,
          status: 'rejected',
          reason,
        })
      }
      expect(await backend.record('workouts', uid)).toBeUndefined()
      expect(await backend.record('meta', 'theme')).toBeUndefined()

      const tombUid = randomUUID()
      const tomb = makeRow(tombUid, 'borrado', {
        deleted: 'true' as unknown as boolean,
        deleted_at: pastIso(30_000),
      })
      const tombResult = await backend.push([tomb])
      expect(tombResult.ok && tombResult.results).toEqual([{ index: 1, status: 'applied' }])
      expect((await backend.record('workouts', tombUid))?.deleted).toBe(true)

      const bracedUid = randomUUID()
      const braced = makeRow(bracedUid, 'uuid', {
        uid: `{${bracedUid.toUpperCase()}}`,
        data: { uid: bracedUid, localDate: '2026-12-22', notes: 'uuid' },
        device: 123 as unknown as string,
      })
      const bracedResult = await backend.push([braced])
      expect(bracedResult.ok && bracedResult.results).toEqual([{ index: 1, status: 'applied' }])
      expect((await backend.record('workouts', bracedUid))?.data.notes).toBe('uuid')
    })

    contractIt('S13: las cuatro claves de contadores de logros son meta permitida y viajan con su valor JSON', async () => {
      const rows: SyncPushRow[] = [
        ['achievementCumulativeBase', { 'sesiones-50': 0 }],
        ['achievementPrBase', { '5': 80 }],
        ['achievementPolicyActivation', { 'racha-7-dias': '2026-02-01' }],
        ['achievementClaimsActivatedAt', '2026-01-10'],
      ].map(([key, value]) => ({
        table: 'meta',
        record_key: key as string,
        data: { key: key as string, value: JSON.stringify(value) },
        deleted: false,
        client_updated_at: pastIso(60_000),
        device: 'contract-device',
        send_id: randomUUID(),
      }))
      const outcome = await backend.push(rows)
      expect(outcome.ok && outcome.results.map((row) => row.status)).toEqual([
        'applied',
        'applied',
        'applied',
        'applied',
      ])
      expect((await backend.record('meta', 'achievementCumulativeBase'))?.data.value).toBe(
        JSON.stringify({ 'sesiones-50': 0 }),
      )
    })

    contractIt('send_id debe ser texto: número, booleano, objeto y arreglo se rechazan', async () => {
      const uid = randomUUID()
      const base = makeRow(uid, 'send-id')
      for (const send_id of [123, true, { a: 1 }, ['x']]) {
        const row = { ...base, send_id } as unknown as SyncPushRow
        const outcome = await backend.push([row])
        expect(outcome.ok && outcome.results[0]).toEqual({
          index: 1,
          status: 'rejected',
          reason: 'invalid_fields',
        })
      }
      expect(await backend.record('workouts', uid)).toBeUndefined()
    })

    contractIt('D1: un envío recortado que salió stale se recuerda y un reintento posterior no aplica', async () => {
      const uid = randomUUID()
      const t0 = pastIso(60_000)
      const existing = makeRow(uid, 'existente', { client_updated_at: t0 })
      expect((await backend.push([existing])).ok).toBe(true)
      const future = new Date(Date.now() + 24 * 3600 * 1000).toISOString()
      const clippedStale = makeRow(uid, '', {
        deleted: true,
        deleted_at: pastIso(120_000),
        client_updated_at: future,
        data: {},
        send_id: 'stale-clipped-send-1',
      })
      const stale = await backend.push([clippedStale])
      expect(stale.ok && stale.results).toEqual([{ index: 1, status: 'stale' }])
      expect((await backend.record('workouts', uid))?.deleted).toBe(false)

      const mutatedRetry = {
        ...clippedStale,
        deleted_at: future,
        client_updated_at: future,
      }
      const retry = await backend.push([mutatedRetry])
      expect(retry.ok && retry.results).toEqual([{ index: 1, status: 'stale' }])
      const rec = await backend.record('workouts', uid)
      expect(rec?.deleted).toBe(false)
      expect(rec?.data.notes).toBe('existente')
    })

    contractIt('medida del servidor: data y lote usan el texto jsonb, no el JSON compacto', async () => {
      const uid = randomUUID()
      const bigRow = makeRow(uid, 'grande')
      bigRow.data = { uid, localDate: '2026-12-22', blob: Array.from({ length: 22_000 }, () => 0) }
      const rowResult = await backend.push([bigRow])
      expect(rowResult.ok && rowResult.results).toEqual([
        { index: 1, status: 'rejected', reason: 'invalid_data' },
      ])
      expect(await backend.record('workouts', uid)).toBeUndefined()

      const rows = Array.from({ length: 20 }, (_, index) => {
        const rowUid = randomUUID()
        const row = makeRow(rowUid, `batch-${index}`)
        row.data = {
          uid: rowUid,
          localDate: '2026-12-22',
          blob: Array.from({ length: 18_750 }, () => 0),
        }
        return row
      })
      const batchResult = await backend.push(rows)
      expect(batchResult.ok).toBe(false)
      if (!batchResult.ok) {
        expect(batchResult.kind).toBe('too_large')
        expect(batchResult.code).toBe('batch_too_large')
      }
      expect(await backend.record('workouts', String(rows[0].record_key))).toBeUndefined()
    })

    contractIt('batch que no es array devuelve invalid_batch', async () => {
      const raw = await backend.pushRaw({})
      expect(raw.ok).toBe(false)
      if (!raw.ok) {
        expect(raw.kind).toBe('invalid_batch')
        expect(raw.code).toBe('invalid_batch')
      }
    })

    contractIt('tombstones: empate gana borrado, sin resurrección y validación de deleted_at', async () => {
      const uid = randomUUID()
      const t1 = pastIso(120_000)
      const edit = makeRow(uid, 'v1', { client_updated_at: t1 })
      expect((await backend.push([edit])).ok).toBe(true)
      const del = makeRow(uid, 'del', {
        client_updated_at: t1,
        deleted: true,
        deleted_at: t1,
        data: {},
      })
      const delResult = await backend.push([del])
      expect(delResult.ok && delResult.results).toEqual([{ index: 1, status: 'applied' }])
      const recDel = await backend.record('workouts', uid)
      expect(recDel?.deleted).toBe(true)

      const tieEdit = makeRow(uid, 'tie', { client_updated_at: t1 })
      const tieResult = await backend.push([tieEdit])
      expect(tieResult.ok && tieResult.results).toEqual([{ index: 1, status: 'stale' }])

      const invalidDel = makeRow(uid, 'bad', {
        deleted: true,
        deleted_at: undefined,
        data: {},
      })
      const invalidResult = await backend.push([invalidDel])
      expect(invalidResult.ok && invalidResult.results).toEqual([
        { index: 1, status: 'rejected', reason: 'invalid_fields' },
      ])

      const revive = makeRow(uid, 'v2', { client_updated_at: pastIso(30_000) })
      const reviveResult = await backend.push([revive])
      expect(reviveResult.ok && reviveResult.results).toEqual([{ index: 1, status: 'applied' }])
      const recRevive = await backend.record('workouts', uid)
      expect(recRevive?.deleted).toBe(false)
      expect(recRevive?.data.notes).toBe('v2')
    })

    contractIt('D1: un mismo envío recortado se aplica una sola vez y no pisa a B; edición nueva sí aplica', async () => {
      const uid = randomUUID()
      const future = new Date(Date.now() + 24 * 3600 * 1000).toISOString()
      const sendA = makeRow(uid, 'A', {
        client_updated_at: future,
        device: 'phone-a',
        send_id: 'send-a1',
      })
      const first = await backend.push([sendA])
      expect(first.ok && first.results).toEqual([{ index: 1, status: 'applied' }])
      const recA = await backend.record('workouts', uid)
      expect(recA?.clientUpdatedAt).toBeLessThanOrEqual(Date.now() + 5_000)

      await sleep(25)
      const sendB = makeRow(uid, 'B', {
        client_updated_at: new Date((recA?.clientUpdatedAt ?? Date.now()) + 1000).toISOString(),
        device: 'phone-b',
      })
      const bResult = await backend.push([sendB])
      expect(bResult.ok && bResult.results).toEqual([{ index: 1, status: 'applied' }])
      const recB = await backend.record('workouts', uid)
      expect(recB?.data.notes).toBe('B')
      const bRevision = recB?.revision

      const retries = [
        sendA,
        { ...sendA, client_updated_at: new Date(Date.now() + 2 * 86400 * 1000).toISOString() },
        { ...sendA, client_updated_at: new Date(Date.now() - 2 * 86400 * 1000).toISOString() },
      ]
      for (const retry of retries) {
        const outcome = await backend.push([retry])
        expect(outcome.ok && outcome.results).toEqual([{ index: 1, status: 'stale' }])
        const rec = await backend.record('workouts', uid)
        expect(rec?.data.notes).toBe('B')
        expect(rec?.revision).toBe(bRevision)
      }

      const newEdit = makeRow(uid, 'A2', {
        client_updated_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        device: 'phone-a',
      })
      const newResult = await backend.push([newEdit])
      expect(newResult.ok && newResult.results).toEqual([{ index: 1, status: 'applied' }])
      const recA2 = await backend.record('workouts', uid)
      expect(recA2?.data.notes).toBe('A2')

      const corrected = makeRow(uid, 'A3', {
        client_updated_at: new Date((recA2?.clientUpdatedAt ?? Date.now()) + 1000).toISOString(),
        device: 'phone-a',
      })
      const correctedResult = await backend.push([corrected])
      expect(correctedResult.ok && correctedResult.results).toEqual([{ index: 1, status: 'applied' }])
      expect((await backend.record('workouts', uid))?.data.notes).toBe('A3')
    })

    contractIt('D1: dos teléfonos adelantados convergen y una edición nueva del primero aplica', async () => {
      const uid = randomUUID()
      const sendA = makeRow(uid, 'A', {
        client_updated_at: new Date(Date.now() + 86400_000).toISOString(),
        device: 'phone-a',
        send_id: 'ahead-a1',
      })
      expect((await backend.push([sendA])).ok).toBe(true)
      await sleep(25)
      const sendB = makeRow(uid, 'B', {
        client_updated_at: new Date(Date.now() + 2 * 86400_000).toISOString(),
        device: 'phone-b',
        send_id: 'ahead-b1',
      })
      expect((await backend.push([sendB])).ok).toBe(true)
      const recB = await backend.record('workouts', uid)
      expect(recB?.data.notes).toBe('B')
      const bRevision = recB?.revision

      const replayA = await backend.push([sendA])
      expect(replayA.ok && replayA.results).toEqual([{ index: 1, status: 'stale' }])
      const stillB = await backend.record('workouts', uid)
      expect(stillB?.data.notes).toBe('B')
      expect(stillB?.revision).toBe(bRevision)

      const newA = makeRow(uid, 'Anew', {
        client_updated_at: new Date(Date.now() + 3 * 86400_000).toISOString(),
        device: 'phone-a',
      })
      expect((await backend.push([newA])).ok).toBe(true)
      expect((await backend.record('workouts', uid))?.data.notes).toBe('Anew')
    })

    contractIt('D1 con tombstones: reintentar un borrado recortado no mata la edición nueva de B', async () => {
      const uid = randomUUID()
      const sendA = makeRow(uid, 'A', {
        client_updated_at: new Date(Date.now() + 86400_000).toISOString(),
        device: 'phone-a',
        send_id: 'tomb-a1',
      })
      expect((await backend.push([sendA])).ok).toBe(true)
      await sleep(25)
      const sendB = makeRow(uid, 'B', {
        client_updated_at: new Date(Date.now() + 86400_000).toISOString(),
        device: 'phone-b',
        send_id: 'tomb-b1',
      })
      expect((await backend.push([sendB])).ok).toBe(true)
      expect((await backend.record('workouts', uid))?.data.notes).toBe('B')

      const futureDel = new Date(Date.now() + 2 * 86400_000).toISOString()
      const tomb = makeRow(uid, 'del', {
        client_updated_at: futureDel,
        deleted: true,
        deleted_at: futureDel,
        data: {},
        device: 'phone-a',
        send_id: 'tomb-del1',
      })
      expect((await backend.push([tomb])).ok).toBe(true)
      expect((await backend.record('workouts', uid))?.deleted).toBe(true)

      await sleep(25)
      const revive = makeRow(uid, 'B2', {
        client_updated_at: new Date(Date.now() + 1000).toISOString(),
        device: 'phone-b',
        send_id: 'tomb-b2',
      })
      expect((await backend.push([revive])).ok).toBe(true)
      const alive = await backend.record('workouts', uid)
      expect(alive?.deleted).toBe(false)
      expect(alive?.data.notes).toBe('B2')
      const aliveRevision = alive?.revision

      for (const retry of [
        tomb,
        {
          ...tomb,
          client_updated_at: new Date(Date.now() - 2 * 86400_000).toISOString(),
          deleted_at: new Date(Date.now() - 2 * 86400_000).toISOString(),
        },
      ]) {
        const outcome = await backend.push([retry])
        expect(outcome.ok && outcome.results).toEqual([{ index: 1, status: 'stale' }])
        const rec = await backend.record('workouts', uid)
        expect(rec?.deleted).toBe(false)
        expect(rec?.data.notes).toBe('B2')
        expect(rec?.revision).toBe(aliveRevision)
      }
    })

    contractIt('batch repetido tras partir: lo ya aplicado queda stale y lo nuevo aplica sin duplicar', async () => {
      const rows = Array.from({ length: 4 }, (_, index) =>
        makeRow(randomUUID(), `split-${index}`, {
          client_updated_at: new Date(Date.now() + 86400_000).toISOString(),
          send_id: `split-${index}`,
        }),
      )
      const firstHalf = await backend.push(rows.slice(0, 2))
      expect(firstHalf.ok && firstHalf.results).toEqual([
        { index: 1, status: 'applied' },
        { index: 2, status: 'applied' },
      ])
      const rec0 = await backend.record('workouts', String(rows[0].record_key))
      const rec1 = await backend.record('workouts', String(rows[1].record_key))
      expect(rec0?.data.notes).toBe('split-0')
      expect(rec1?.data.notes).toBe('split-1')

      const replay = await backend.push(rows)
      expect(replay.ok && replay.results).toEqual([
        { index: 1, status: 'stale' },
        { index: 2, status: 'stale' },
        { index: 3, status: 'applied' },
        { index: 4, status: 'applied' },
      ])
      expect((await backend.record('workouts', String(rows[0].record_key)))?.revision).toBe(rec0?.revision)
      expect((await backend.record('workouts', String(rows[1].record_key)))?.revision).toBe(rec1?.revision)
      expect((await backend.record('workouts', String(rows[2].record_key)))?.data.notes).toBe('split-2')
      expect((await backend.record('workouts', String(rows[3].record_key)))?.data.notes).toBe('split-3')
    })

    contractIt('replays concurrentes del mismo envío: uno aplica y el otro queda stale', async () => {
      const uid = randomUUID()
      const row = makeRow(uid, 'concurrent', {
        client_updated_at: new Date(Date.now() + 86400_000).toISOString(),
        send_id: 'concurrent-1',
      })
      const [left, right] = await Promise.all([backend.push([row]), backend.push([row])])
      expect(left.ok).toBe(true)
      expect(right.ok).toBe(true)
      if (left.ok && right.ok) {
        const statuses = [left.results[0].status, right.results[0].status].sort()
        expect(statuses).toEqual(['applied', 'stale'])
      }
      const rec = await backend.record('workouts', uid)
      expect(rec?.data.notes).toBe('concurrent')
    })
  })
}
