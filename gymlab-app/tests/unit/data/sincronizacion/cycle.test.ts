// @vitest-environment node
// Propósito: un ciclo de sincronización con error de subida que el servidor respondió (503, cuota llena) igual hace pull para bajar cambios de otros teléfonos; el pull exitoso no borra el error de subida ni adelanta la «última vez» (lastSyncAt) que muestra la UI; la cola de subida queda como la dejó el error.
// Cubre: F150 U6 (S5, S7) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/cycle.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { SyncPushTransportError, type SyncOutboxRow, type SyncStateRow } from '@/domain/sync'
import type { SyncPullTransport } from '@/domain/syncPull'
import { runSyncCycle } from '@/data/sync/cycle'
import {
  ACCOUNT_A,
  SESSION_A,
  nextUid,
  openAccount,
  pushRemote,
  transportFor,
  workoutWire,
} from '../../../helpers/sincronizacion/pullFixtures'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

const START = new Date('2026-12-30T12:00:00.000Z').getTime()
const LAST_OK = '2026-12-30T11:00:00.000Z'

const addWorkout = async (db: Awaited<ReturnType<typeof openAccount>>): Promise<void> => {
  await db.table('workouts').add({
    id: 1,
    uid: nextUid(),
    startedAt: LAST_OK,
    finishedAt: LAST_OK,
    routineId: null,
    routineDayId: null,
    localDate: '2026-12-30',
    notes: 'w1',
  } as never)
}

const runOnce = async (error: SyncPushTransportError) => {
  const db = await openAccount(ACCOUNT_A)
  await addWorkout(db)
  await db.table('syncState').put({
    key: 'state',
    lastSyncAt: LAST_OK,
    status: 'idle',
  })
  const server = new FakeSyncServer({ now: () => new Date(START) })
  const remoteUid = nextUid()
  pushRemote(server, [workoutWire(remoteUid, { client_updated_at: '2026-12-01T10:00:00.000Z' })], ACCOUNT_A)
  let pullCalls = 0
  const basePull = transportFor(server, ACCOUNT_A)
  const pullTransport: SyncPullTransport = {
    async pull(cursors, options) {
      pullCalls += 1
      return basePull.pull(cursors, options)
    },
  }
  const result = await runSyncCycle({
    db,
    getSession: async () => SESSION_A,
    accountsEnabled: () => true,
    isActiveWorkout: () => false,
    isSessionValid: () => true,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    now: () => new Date(START),
    ownerId: 'tab-cycle',
    pushTransport: {
      async push() {
        throw error
      },
    },
    pullTransport,
  })
  const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
  const outbox = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
  const workouts = (await db.table('workouts').toArray()) as Array<{ uid?: string }>
  return { state, outbox, pullCalls, result, workouts, remoteUid }
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('runSyncCycle · errores de subida', () => {
  it('503 hace pull de cambios remotos pero conserva el error de subida y la última vez exitosa', async () => {
    const { state, outbox, pullCalls, workouts, remoteUid } = await runOnce(
      new SyncPushTransportError('server', 'http_503'),
    )
    expect(pullCalls).toBe(1)
    expect(workouts.some((w) => w.uid === remoteUid)).toBe(true)
    expect(state?.status).toBe('retry')
    expect(state?.lastError).toBe('http_503')
    expect(state?.lastSyncAt).toBe(LAST_OK)
    const pending = outbox.filter((row) => row.status === 'pending')
    expect(pending.length).toBeGreaterThan(0)
    expect(pending[0]?.attempts).toBeGreaterThanOrEqual(1)
    expect(pending[0]?.nextAttemptAt).toBeTruthy()
  })

  it('quota_exceeded hace pull de cambios remotos, conserva el error y no toca la cola', async () => {
    const { state, outbox, pullCalls, workouts, remoteUid } = await runOnce(
      new SyncPushTransportError('quota_exceeded', 'quota_exceeded'),
    )
    expect(pullCalls).toBe(1)
    expect(workouts.some((w) => w.uid === remoteUid)).toBe(true)
    expect(state?.status).toBe('retry')
    expect(state?.lastError).toBe('quota_exceeded')
    expect(state?.lastSyncAt).toBe(LAST_OK)
    const pending = outbox.filter((row) => row.status === 'pending')
    expect(pending.length).toBeGreaterThan(0)
    expect(pending[0]?.attempts ?? 0).toBe(0)
    expect(pending[0]?.nextAttemptAt).toBeUndefined()
  })

  it('sin último ciclo exitoso, un pull tras cuota no inventa una última vez', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db)
    const server = new FakeSyncServer({ now: () => new Date(START) })
    const result = await runSyncCycle({
      db,
      getSession: async () => SESSION_A,
      accountsEnabled: () => true,
      isActiveWorkout: () => false,
      isSessionValid: () => true,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      now: () => new Date(START),
      ownerId: 'tab-cycle',
      pushTransport: {
        async push() {
          throw new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
        },
      },
      pullTransport: transportFor(server, ACCOUNT_A),
    })
    const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
    expect(result.pull?.status).toBe('done')
    expect(state?.status).toBe('retry')
    expect(state?.lastError).toBe('quota_exceeded')
    expect(state?.lastSyncAt).toBeUndefined()
  })
})
