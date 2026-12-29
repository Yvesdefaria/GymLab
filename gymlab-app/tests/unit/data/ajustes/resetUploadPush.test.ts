// Propósito: Puerto del reset con sesión activa (F150 U4): corre la subida y solo confirma cuando el servidor confirmó toda la cola, no hay failed/pending y la cuenta está inicializada (bootstrap); cualquier duda bloquea el reset.
// Cubre: F148.8 S2/S3 + F150 U4 (diseño §4.3, §5) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetUploadPush.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import { SyncPushTransportError, type SyncPushTransport } from '@/domain/sync'
import { createResetUploadPort, type ResetUploadPortDeps } from '@/data/sync/resetUploadPort'
import { closeOpened, openDbWithHooks } from '../../../helpers/sincronizacion/syncDb'
import { FakeSyncServer, createFakeSyncTransport } from '../../../helpers/sincronizacion/fakeSyncServer'

const ACCOUNT_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACCOUNT_B = '11111111-2222-4333-8444-555555555555'
const SESSION_A = {
  userId: ACCOUNT_A,
  email: 'a@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}
const OLD = '2025-01-01T08:00:00.000Z'
const UID = '0193b0c4-7a11-7c3e-9a10-000000000501'

const openAccount = (id = ACCOUNT_A): Promise<GymLabDB> => openDbWithHooks(dbNameFor(id))

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

const addWorkout = (db: GymLabDB) =>
  db.table('workouts').add({
    id: 1,
    uid: UID,
    startedAt: OLD,
    finishedAt: null,
    routineId: null,
    routineDayId: null,
    localDate: '2026-12-22',
    notes: 'pendiente',
  } as never)

const baseDeps = (db: GymLabDB, transport: SyncPushTransport): ResetUploadPortDeps => ({
  accountsEnabled: () => true,
  readSession: async () => ({ sessionActive: true, activeAccountId: ACCOUNT_A }),
  getDb: async () => db,
  getSession: async () => SESSION_A,
  transport,
  isSessionValid: () => true,
  isActiveWorkout: () => false,
  isReadOnly: () => false,
  isResetInProgress: () => false,
  isRestoreInProgress: () => false,
  now: () => new Date('2026-12-22T10:00:00.000Z'),
})

describe('puerto del reset con subida real', () => {
  it('confirma solo con la cola entera subida y bootstrap marcado', async () => {
    const db = await openAccount()
    await addWorkout(db)
    await db.table('syncState').put({ key: 'state', deviceId: 'd1', bootstrap: true })
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const outcome = await createResetUploadPort(baseDeps(db, transport))()
    expect(outcome).toBe('confirmed')
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(1)
    expect((await db.table('syncOutbox').toArray()).every((r) => r.status === 'sent')).toBe(true)
  })

  it('sin bootstrap corre la subida pero no confirma: la nube no prueba tener todo', async () => {
    const db = await openAccount()
    await addWorkout(db)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const outcome = await createResetUploadPort(baseDeps(db, transport))()
    expect(transport.calls).toHaveLength(1)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(1)
    expect(outcome).toBe('unavailable')
  })

  it('si queda una fila failed o pending el reset queda bloqueado', async () => {
    const db = await openAccount()
    await addWorkout(db)
    await db.table('syncState').put({ key: 'state', bootstrap: true })
    const server = new FakeSyncServer({ quotaRows: 0 })
    const transport = createFakeSyncTransport(server)
    const outcome = await createResetUploadPort(baseDeps(db, transport))()
    expect(outcome).toBe('failed')
    expect(await db.table('workouts').count()).toBe(1)
    expect((await db.table('syncOutbox').toArray())[0].status).toBe('pending')
    expect(await db.table('syncState').get('state')).toMatchObject({
      status: 'retry',
      lastError: 'quota_exceeded',
    })
  })

  it('con un fallo pendiente en la cola o un tombstone sin empujar nunca confirma', async () => {
    const db = await openAccount()
    await db.table('syncState').put({ key: 'state', bootstrap: true })
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    await db.table('syncOutbox').add({
      tableName: 'workouts',
      recordKey: UID,
      uid: UID,
      op: 'upsert',
      clientUpdatedAt: OLD,
      status: 'failed',
      attempts: 8,
      lastError: 'network',
      createdAt: OLD,
    })
    expect(await createResetUploadPort(baseDeps(db, transport))()).toBe('failed')

    await db.table('syncOutbox').clear()
    await db.table('syncTombstones').add({
      tableName: 'workouts',
      recordKey: UID,
      deletedAt: OLD,
    })
    expect(await createResetUploadPort(baseDeps(db, transport))()).toBe('failed')
  })

  it('offline no toca la cola y devuelve offline; 401 devuelve failed con la cola intacta', async () => {
    const db = await openAccount()
    await addWorkout(db)
    const before = await db.table('syncOutbox').toArray()
    const offline = createResetUploadPort(
      baseDeps(db, {
        push: async () => {
          throw new SyncPushTransportError('offline', 'offline')
        },
      }),
    )
    expect(await offline()).toBe('offline')
    expect(await db.table('syncOutbox').toArray()).toEqual(before)
    const unauthorized = createResetUploadPort(
      baseDeps(db, {
        push: async () => {
          throw new SyncPushTransportError('unauthorized', 'unauthorized')
        },
      }),
    )
    expect(await unauthorized()).toBe('failed')
    expect(await db.table('syncOutbox').toArray()).toEqual(before)
  })

  it('sin sesión activa, con otra cuenta o con el interruptor apagado devuelve unavailable sin subir', async () => {
    const db = await openAccount()
    await addWorkout(db)
    const calls: unknown[] = []
    const transport: SyncPushTransport = {
      push: async () => {
        calls.push(1)
        return { results: [] }
      },
    }
    for (const overrides of [
      { readSession: async () => ({ sessionActive: false, activeAccountId: null }) },
      { readSession: async () => ({ sessionActive: true, activeAccountId: ACCOUNT_B }) },
      { accountsEnabled: () => false },
      { getSession: async () => ({ ...SESSION_A, userId: ACCOUNT_B }) },
    ] as Array<Partial<ResetUploadPortDeps>>) {
      const outcome = await createResetUploadPort({ ...baseDeps(db, transport), ...overrides })()
      expect(['unavailable', 'failed']).toContain(outcome)
      expect(outcome).not.toBe('confirmed')
    }
    expect(calls).toHaveLength(0)
  })

  it('con entreno activo o solo lectura queda bloqueado sin confirmar', async () => {
    const db = await openAccount()
    await addWorkout(db)
    await db.table('syncState').put({ key: 'state', bootstrap: true })
    const transport: SyncPushTransport = { push: async () => ({ results: [] }) }
    expect(
      await createResetUploadPort({ ...baseDeps(db, transport), isActiveWorkout: () => true })(),
    ).toBe('failed')
    expect(
      await createResetUploadPort({ ...baseDeps(db, transport), isReadOnly: () => true })(),
    ).toBe('failed')
  })
})
