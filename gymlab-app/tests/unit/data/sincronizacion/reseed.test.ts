// Propósito: R1 — un reseed por SEED_VERSION en una base de cuenta conserva las rutinas/días/ítems propios con su updatedAt original y no llena la outbox ni deja tombstones.
// Cubre: F150 U3 (advisory R1, S2–S4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/reseed.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dbNameFor } from '@/domain/accountDb'

const ACCOUNT_ID = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACCOUNT_DB = dbNameFor(ACCOUNT_ID)
const OLD = '2025-03-04T10:00:00.000Z'

const memoryStorage = () => {
  const values = new Map<string, string>()
  values.set('gymlab.activeAccountId', ACCOUNT_ID)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
  }
}

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.resetModules()
  await Dexie.delete(ACCOUNT_DB)
  await Dexie.delete('GymLabDB')
})

describe('R1 · reseed en base de cuenta', () => {
  it('no encola altas de rutinas propias y mantiene su updatedAt', async () => {
    vi.stubGlobal('localStorage', memoryStorage())
    vi.resetModules()
    const flags = await import('@/contracts/featureFlags')
    flags.setAccountsUiEnabledForTests(true)
    try {
      const { db } = await import('@/data/repositories/dexie/db')
      await db.open()
      await db.transaction('rw', [db.profile, db.routines, db.routineDays, db.routineItems], async (tx) => {
        const { markRestoreTransaction } = await import('@/data/repositories/dexie/syncHooks')
        markRestoreTransaction(tx)
        await db.table('profile').put({
          id: 1,
          displayName: 'Atleta',
          weeklyGoal: 3,
          userId: 'u-1',
          createdAt: OLD,
        })
        await db.table('routines').add({
          id: 10001,
          slug: 'mia',
          title: 'Mía',
          objective: 'fuerza',
          level: 'principiante',
          description: '',
          daysCount: 1,
          isCustom: true,
          uid: 'r-propia',
          updatedAt: OLD,
        } as never)
        await db.table('routineDays').add({
          id: 10002,
          routineId: 10001,
          dayIndex: 0,
          name: 'Día 1',
          uid: 'd-propio',
          updatedAt: OLD,
        } as never)
        await db.table('routineItems').add({
          id: 10003,
          routineDayId: 10002,
          exerciseId: 1,
          targetSets: 3,
          targetReps: 8,
          restSec: 60,
          order: 0,
          uid: 'i-propio',
          updatedAt: OLD,
        } as never)
      })
      await db.table('meta').put({ key: 'seedVersion', value: 'viejo' })
      await db.table('syncOutbox').clear()
      await db.table('syncTombstones').clear()

      const { ensureSeeded } = await import('@/data/seed/reseeder')
      await ensureSeeded()

      expect(await db.table('routines').get(10001)).toMatchObject({
        uid: 'r-propia',
        updatedAt: OLD,
        isCustom: true,
      })
      expect(await db.table('routineDays').get(10002)).toMatchObject({
        uid: 'd-propio',
        updatedAt: OLD,
      })
      expect(await db.table('routineItems').get(10003)).toMatchObject({
        uid: 'i-propio',
        updatedAt: OLD,
      })
      expect(await db.table('syncOutbox').count()).toBe(0)
      expect(await db.table('syncTombstones').count()).toBe(0)
    } finally {
      flags.setAccountsUiEnabledForTests(false)
    }
  })
})
