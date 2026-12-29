// Propósito: Dos teléfonos crean offline el mismo día de peso; al sincronizar gana la edición más reciente, no se duplican filas por día y ambas bases convergen (identidad por localDate, uid local preservado).
// Cubre: F150 U5 (S5, C4, diseño §4.4, §8 fila U5) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullTwoDevices.test.ts
import 'fake-indexeddb/auto'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import type { DexieOptions } from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import { dbNameFor } from '@/domain/accountDb'
import type { SyncPushTransport } from '@/domain/sync'
import type { SyncPullTransport } from '@/domain/syncPull'
import { ACCOUNT_A, SESSION_A, server, nextUid } from '../../../helpers/sincronizacion/pullFixtures'

const makeDeviceDb = async (): Promise<GymLabDB> => {
  const options = { indexedDB: new IDBFactory(), IDBKeyRange } as unknown as DexieOptions
  const db = createDb(dbNameFor(ACCOUNT_A), options)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  return db
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(() => {
  vi.useRealTimers()
  setAccountsUiEnabledForTests(false)
})

describe('dos teléfonos y el mismo día de peso', () => {
  it('crean el peso offline el mismo día y convergen a una sola fila con la edición más reciente', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const dbA = await makeDeviceDb()
    const dbB = await makeDeviceDb()
    const srv = server()
    const pushTransport: SyncPushTransport = {
      async push(rows, options) {
        return srv.push(options.userId, rows)
      },
    }
    const pullTransport: SyncPullTransport = {
      async pull(cursors, options) {
        return srv.pull(options.userId, cursors, options.limit)
      },
    }

    vi.setSystemTime(new Date('2026-12-20T08:00:00.000Z'))
    await dbA.table('bodyWeight').add({
      id: 1,
      uid: nextUid(),
      localDate: '2026-12-20',
      weightKg: 80,
      createdAt: '2026-12-20T08:00:00.000Z',
    } as never)
    vi.setSystemTime(new Date('2026-12-20T09:00:00.000Z'))
    await dbB.table('bodyWeight').add({
      id: 1,
      uid: nextUid(),
      localDate: '2026-12-20',
      weightKg: 81,
      createdAt: '2026-12-20T09:00:00.000Z',
    } as never)

    const clockA = { ms: Date.parse('2026-12-20T10:10:00.000Z') }
    const clockB = { ms: Date.parse('2026-12-20T10:05:00.000Z') }
    const deps = (db: GymLabDB, clock: { ms: number }) => ({
      db,
      getSession: async () => SESSION_A,
      isSessionValid: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      accountsEnabled: () => true,
      now: () => new Date(clock.ms),
      ownerId: `dev-${db.name}`,
    })

    await createPushEngine({ ...deps(dbA, clockA), transport: pushTransport }).push()
    await createPushEngine({ ...deps(dbB, clockB), transport: pushTransport }).push()
    await createPullEngine({ ...deps(dbA, clockA), transport: pullTransport }).pull()
    await createPullEngine({ ...deps(dbB, clockB), transport: pullTransport }).pull()
    // Un segundo ciclo deja los cursores y PRs al día en ambos.
    await createPushEngine({ ...deps(dbA, clockA), transport: pushTransport }).push()
    await createPushEngine({ ...deps(dbB, clockB), transport: pushTransport }).push()
    await createPullEngine({ ...deps(dbA, clockA), transport: pullTransport }).pull()
    await createPullEngine({ ...deps(dbB, clockB), transport: pullTransport }).pull()

    for (const db of [dbA, dbB]) {
      const weights = (await db.table('bodyWeight').toArray()) as Array<Record<string, unknown>>
      expect(weights).toHaveLength(1)
      expect(weights[0]).toMatchObject({ localDate: '2026-12-20', weightKg: 81 })
    }
    dbA.close()
    dbB.close()
  })
})
