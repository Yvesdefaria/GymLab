// Propósito: En la base anónima (aun con el interruptor de cuentas encendido) las escrituras mantienen exactamente sus valores de retorno y datos, sin crear entradas en syncOutbox ni syncTombstones.
// Cubre: F150 U3 (advisory paridad anónima, S2–S4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/anonParity.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { clearSyncState, closeOpened, openAnonDb } from '../../../helpers/sincronizacion/syncDb'

const OLD = '2025-01-01T08:00:00.000Z'

const workout = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  startedAt: OLD,
  finishedAt: null,
  routineId: null,
  routineDayId: null,
  localDate: `2026-12-${String(id).padStart(2, '0')}`,
  notes: `w${id}`,
  ...over,
})

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('paridad de la base anónima', () => {
  it('add/put/update/delete/bulkAdd/clear devuelven lo mismo y la outbox queda en 0', async () => {
    const db = await openAnonDb()
    await clearSyncState(db)

    expect(await db.table('workouts').add(workout(1))).toBe(1)
    expect(await db.table('workouts').put(workout(1, { notes: 'put' }))).toBe(1)
    expect(await db.table('workouts').update(1, { notes: 'update' })).toBe(1)
    expect(await db.table('workouts').bulkAdd([workout(2), workout(3)])).toBe(3)
    expect(await db.table('workouts').delete(2)).toBeUndefined()
    expect(await db.table('workouts').count()).toBe(2)
    expect(await db.table('workouts').clear()).toBeUndefined()
    expect(await db.table('workouts').count()).toBe(0)

    const stored = await db.table('syncOutbox').toArray()
    const stones = await db.table('syncTombstones').toArray()
    expect(stored).toHaveLength(0)
    expect(stones).toHaveLength(0)
  })
})
