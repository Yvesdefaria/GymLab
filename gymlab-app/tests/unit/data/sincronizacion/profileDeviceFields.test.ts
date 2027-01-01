// Propósito: abrir una cuenta o completar campos de dispositivo del perfil (userId) no re-estampa updatedAt ni encola: con dos teléfonos, B edita el perfil y A (copia vieja sin userId) se reinicia y sincroniza, la edición de B gana en ambos; el userId local se conserva al aplicar la fila remota.
// Cubre: F150 U7 T4b (L9, S9, C7, S8) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/profileDeviceFields.test.ts
import 'fake-indexeddb/auto'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import type { DexieOptions } from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks, markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import { dbNameFor } from '@/domain/accountDb'
import type { SyncOutboxRow, SyncPushRow } from '@/domain/sync'
import { ensureProfileRow } from '@/data/repositories/dexie/profileRepo'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import { ACCOUNT_A } from '../../../helpers/sincronizacion/pullFixtures'

const START = Date.parse('2026-12-30T10:00:00.000Z')
const at = (seconds: number): string => new Date(START + seconds * 1000).toISOString()
const T1 = at(0)
const T2 = at(60)
const T3 = at(120)
const PUID = '0193b0c4-7a11-7c3e-9a10-777777777777'

interface Device {
  id: string
  db: GymLabDB
  clock: number
}

const openDevice = async (id: string): Promise<Device> => {
  const indexedDB = new IDBFactory()
  const options = { indexedDB, IDBKeyRange } as unknown as DexieOptions
  const db = createDb(dbNameFor(ACCOUNT_A), options)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  await db.transaction('rw', ['profile', 'syncOutbox', 'syncTombstones'], async (tx) => {
    markRestoreTransaction(tx)
    await db.table('profile').put({
      id: 1,
      uid: PUID,
      displayName: id === 'A' ? 'Perfil viejo' : 'Perfil B',
      weeklyGoal: 5,
      createdAt: T1,
      updatedAt: T1,
      ...(id === 'B' ? { userId: 'device-b' } : {}),
    } as never)
  })
  await db.table('syncOutbox').clear()
  await db.table('syncTombstones').clear()
  return { id, db, clock: START }
}

const setClock = (device: Device, seconds: number): void => {
  device.clock = START + seconds * 1000
  vi.setSystemTime(new Date(device.clock))
}

const session = {
  userId: ACCOUNT_A,
  email: 'profile@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}

const enginesOf = (device: Device, server: FakeSyncServer) => ({
  push: createPushEngine({
    db: device.db,
    transport: {
      async push(rows: SyncPushRow[], options: { userId: string }) {
        return server.push(options.userId, rows)
      },
    },
    getSession: async () => session,
    isSessionValid: () => true,
    isActiveWorkout: () => false,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    accountsEnabled: () => true,
    now: () => new Date(device.clock),
    ownerId: 'dev-' + device.id,
    jitterMs: () => 0,
  }),
  pull: createPullEngine({
      db: device.db,
      transport: {
        async pull(cursors: Record<string, number>, options: { limit: number }) {
          return server.pull(ACCOUNT_A, cursors, options.limit)
        },
      },
      getSession: async () => session,
      isSessionValid: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      accountsEnabled: () => true,
      now: () => new Date(device.clock),
      ownerId: 'pull-' + device.id,
  }),
})

const profileOf = async (device: Device): Promise<Record<string, unknown>> =>
  (await device.db.table('profile').get(1)) as Record<string, unknown>

const profileOutbox = async (device: Device): Promise<SyncOutboxRow[]> =>
  ((await device.db.table('syncOutbox').toArray()) as SyncOutboxRow[]).filter(
    (row) => row.tableName === 'profile',
  )

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(START))
})

afterEach(() => {
  vi.useRealTimers()
  setAccountsUiEnabledForTests(false)
})

describe('F150 U7 · abrir la cuenta y campos de dispositivo del perfil', () => {
  it('B edita el perfil y A (copia vieja) se reinicia y sincroniza: gana la edición de B en ambos', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 3600_000) })
    const a = await openDevice('A')
    const b = await openDevice('B')

    // B edita su perfil y lo sube.
    setClock(b, 60)
    await b.db.table('profile').update(1, { displayName: 'Editado en B', weeklyGoal: 4 })
    const bEngine = enginesOf(b, server)
    const pushedB = await bEngine.push.push()
    expect(pushedB.status).toBe('done')
    const afterB = await profileOf(b)
    expect(afterB.displayName).toBe('Editado en B')
    expect(afterB.updatedAt).toBe(T2)

    // A es una copia vieja (sin userId). Al abrir la cuenta se completa userId sin
    // tocar updatedAt ni encolar nada.
    setClock(a, 120)
    const ensured = await ensureProfileRow(a.db)
    expect(ensured.userId).toBeTruthy()
    const afterEnsure = await profileOf(a)
    expect(afterEnsure.displayName).toBe('Perfil viejo')
    expect(afterEnsure.updatedAt, 'abrir la cuenta no re-estampa updatedAt').toBe(T1)
    expect(await profileOutbox(a), 'userId no encola').toHaveLength(0)

    // A sincroniza: la bajada aplica la edición de B (más reciente), no la pisa con su copia vieja.
    const aEngine = enginesOf(a, server)
    const pushedA = await aEngine.push.push()
    expect(pushedA.status).toBe('done')
    expect(await profileOutbox(a)).toHaveLength(0)
    const pulled = await aEngine.pull.pull()
    expect(pulled.status).toBe('done')
    const afterPullA = await profileOf(a)
    expect(afterPullA.displayName).toBe('Editado en B')
    expect(afterPullA.weeklyGoal).toBe(4)
    expect(afterPullA.updatedAt).toBe(T2)
    // El userId es del dispositivo: se conserva al aplicar la fila remota.
    expect(afterPullA.userId).toBe(ensured.userId)
    expect(afterPullA.uid).toBe(PUID)

    // B vuelve a bajar: sigue con su edición y la misma hora.
    setClock(b, 180)
    const pulledB = await enginesOf(b, server).pull.pull()
    expect(pulledB.status).toBe('done')
    const finalB = await profileOf(b)
    expect(finalB.displayName).toBe('Editado en B')
    expect(finalB.updatedAt).toBe(T2)
    expect(finalB.userId).toBe('device-b')
  })

  it('escribir solo campos de dispositivo (userId) no mueve updatedAt ni encola en el perfil', async () => {
    const a = await openDevice('A')
    setClock(a, 120)
    await a.db.table('profile').update(1, { userId: 'nuevo-device-id' })
    const row = await profileOf(a)
    expect(row.userId).toBe('nuevo-device-id')
    expect(row.updatedAt).toBe(T1)
    expect(await profileOutbox(a)).toHaveLength(0)

    // Otros campos de dispositivo/caché de otras tablas tampoco son ediciones de usuario.
    await a.db.transaction('rw', ['dailySteps', 'syncOutbox'], async (tx) => {
      markRestoreTransaction(tx)
      await a.db.table('dailySteps').put({
        id: 1,
        localDate: '2026-12-01',
        steps: 1000,
        syncedAt: T1,
        updatedAt: T1,
      } as never)
      await a.db.table('syncOutbox').clear()
    })
    await a.db.table('dailySteps').update(1, { syncedAt: T3 })
    const step = (await a.db.table('dailySteps').get(1)) as Record<string, unknown>
    expect(step.updatedAt).toBe(T1)
    expect(await a.db.table('syncOutbox').count()).toBe(0)

    // Un cambio real sí mueve updatedAt y encola.
    await a.db.table('profile').update(1, { displayName: 'Cambio real' })
    const changed = await profileOf(a)
    expect(changed.updatedAt).toBe(T3)
    expect(await profileOutbox(a)).toHaveLength(1)
  })
})
