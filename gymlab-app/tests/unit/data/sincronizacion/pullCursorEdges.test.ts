// Propósito: Bordes del cursor por tabla U5: dos tablas con la misma revisión no se pisan el cursor entre sí y una fila con revisión menor que el cursor (commit tardío) que el servidor exponga se aplica igual sin retroceder el cursor.
// Cubre: F150 U5 (S5, C6, diseño §3.5, §4.4, §8 fila U5) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullCursorEdges.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import {
  T0,
  cursorOf,
  nextUid,
  openAccount,
  pullTo,
  rawPullRow,
  retryRows,
  rowsOf,
  server,
  workoutWire,
  weightWire,
} from '../../../helpers/sincronizacion/pullFixtures'
import type { SyncPullRow } from '@/domain/syncPull'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

const asPullRow = (wire: ReturnType<typeof workoutWire>, revision: number): SyncPullRow =>
  rawPullRow({
    table_name: wire.table,
    record_key: String(wire.record_key),
    uid: wire.uid ?? null,
    data: wire.data,
    deleted: false,
    revision,
    client_updated_at: wire.client_updated_at,
  })

describe('bordes de cursor', () => {
  it('misma revisión en dos tablas distintas: los cursores por tabla avanzan de forma independiente', async () => {
    const db = await openAccount()
    const wUid = nextUid()
    const rows: SyncPullRow[] = [
      asPullRow(workoutWire(wUid, { uid: wUid, client_updated_at: T0 }), 10),
      asPullRow(weightWire('2026-12-01', 80, { client_updated_at: T0 }), 10),
    ]
    const calls: Array<Record<string, number>> = []
    const transport = {
      async pull(cursors: Record<string, number>, options: { limit: number }) {
        calls.push({ ...cursors })
        return rows
          .filter((row) => Number(row.revision) > (cursors[row.table_name] ?? 0))
          .slice(0, options.limit)
      },
    }
    const result = await pullTo(server(), { db, transport, pageSize: 1 }).pull()
    expect(result.status).toBe('done')
    expect(result.pages).toBeGreaterThanOrEqual(2)
    expect(calls[0]).toEqual({})
    expect(calls[1]?.workouts).toBe(10)
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect(await rowsOf(db, 'bodyWeight')).toHaveLength(1)
    expect(await cursorOf(db, 'workouts')).toBe(10)
    expect(await cursorOf(db, 'bodyWeight')).toBe(10)
    expect(await retryRows(db)).toEqual([])
  })

  it('una fila con revisión menor que el cursor (commit tardío expuesto por el servidor) se aplica y no retrocede el cursor', async () => {
    const db = await openAccount()
    const w1 = nextUid()
    const w2 = nextUid()
    const late = asPullRow(workoutWire(w1, { uid: w1, client_updated_at: T0 }, { notes: 'tarde' }), 10)
    const early = asPullRow(workoutWire(w2, { uid: w2, client_updated_at: T0 }, { notes: 'primero' }), 20)
    let page = 0
    const transport = {
      async pull(_cursors: Record<string, number>, options: { limit: number }) {
        page += 1
        if (page === 1) return [early].slice(0, options.limit)
        if (page === 2) return [late].slice(0, options.limit)
        return []
      },
    }
    const result = await pullTo(server(), { db, transport, pageSize: 1 }).pull()
    expect(result.status).toBe('done')
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts.map((w) => w.uid).sort()).toEqual([w1, w2].sort())
    expect(await cursorOf(db, 'workouts')).toBe(20)
    expect(await retryRows(db)).toEqual([])
  })
})
