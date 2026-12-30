/// <reference types="node" />
// Propósito: «Reintentar» devuelve a la cola TODAS las filas failed (incluidas las que fallaron por su padre), conserva sendId en los reintentos, crea el que falta y corre un ciclo que las sube en orden padre→hijo.
// Cubre: F150 U6 (S5) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/retryFailed.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { type SyncOutboxRow } from '@/domain/sync'
import { createSyncScheduler } from '@/data/sync/scheduler'
import { requeueFailedSyncRows } from '@/data/sync/retryFailed'
import { setSyncController } from '@/data/sync/statusBus'
import { nextUid, openAccount, transportFor } from '../../../helpers/sincronizacion/pullFixtures'
import { ACCOUNT_A, SESSION_A } from '../../../helpers/sincronizacion/pullFixtures'
import { FakeSyncServer, createFakeSyncTransport } from '../../../helpers/sincronizacion/fakeSyncServer'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

const T0 = '2026-12-30T10:00:00.000Z'

const flush = async (): Promise<void> => {
  for (let i = 0; i < 120; i += 1) {
    for (let j = 0; j < 3; j += 1) await Promise.resolve()
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}

const row = (over: Partial<SyncOutboxRow> & { seq: number; tableName: string; recordKey: string }): SyncOutboxRow => ({
  op: 'upsert',
  clientUpdatedAt: T0,
  status: 'failed',
  attempts: 3,
  lastError: 'invalid_data',
  createdAt: T0,
  version: 1,
  ...over,
})

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setSyncController(null)
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('requeueFailedSyncRows', () => {
  it('devuelve a pending todas las failed (también parent_failed y renacimientos) y no toca sent ni pendientes', async () => {
    const db = await openAccount(ACCOUNT_A)
    const outbox = db.table('syncOutbox')
    const parentUid = nextUid()
    const childUid = nextUid()
    const rows: SyncOutboxRow[] = [
      row({ seq: 1, tableName: 'workouts', recordKey: parentUid, uid: parentUid, sendId: 'send-parent' }),
      row({
        seq: 2,
        tableName: 'workoutSets',
        recordKey: childUid,
        uid: childUid,
        lastError: 'parent_failed',
        attempts: 0,
      }),
      row({ seq: 3, tableName: 'bodyWeight', recordKey: '2026-12-29', sendId: '', lastError: 'invalid_key' }),
      row({ seq: 4, tableName: 'routines', recordKey: nextUid(), revival: true, lastError: 'parent_failed' }),
      row({ seq: 5, tableName: 'profile', recordKey: '1', status: 'sent', attempts: 0 }),
      row({
        seq: 6,
        tableName: 'meta',
        recordKey: 'stepsGoal',
        status: 'pending',
        attempts: 2,
        lastError: 'network',
        nextAttemptAt: '2026-12-30T10:05:00.000Z',
        sendId: 'send-meta',
      }),
    ]
    for (const entry of rows) await outbox.put(entry)

    const requeued = await requeueFailedSyncRows(db, new Date('2026-12-30T12:00:00.000Z'))
    expect(requeued).toBe(4)

    const after = (await outbox.toArray()) as SyncOutboxRow[]
    const bySeq = new Map(after.map((entry) => [entry.seq, entry]))
    // Padre: conserva su sendId y pierde error/nextAttemptAt; vuelve pending con 0 intentos.
    expect(bySeq.get(1)).toMatchObject({
      status: 'pending',
      attempts: 0,
      sendId: 'send-parent',
    })
    expect(bySeq.get(1)?.lastError).toBeUndefined()
    expect(bySeq.get(1)?.nextAttemptAt).toBeUndefined()
    // Hijo que falló por el padre: también vuelve y estrena sendId persistido.
    const child = bySeq.get(2)!
    expect(child.status).toBe('pending')
    expect(child.attempts).toBe(0)
    expect(child.lastError).toBeUndefined()
    expect(typeof child.sendId).toBe('string')
    expect((child.sendId ?? '').length).toBeGreaterThan(0)
    // sendId vacío se reemplaza por uno nuevo; los renacimientos no se esconden.
    const bodyWeight = bySeq.get(3)!
    expect(bodyWeight.status).toBe('pending')
    expect(bodyWeight.sendId).not.toBe('')
    expect(bySeq.get(4)?.status).toBe('pending')
    expect((bySeq.get(4)?.sendId ?? '').length).toBeGreaterThan(0)
    // No se toca lo enviado ni lo que ya esperaba reintento.
    expect(bySeq.get(5)?.status).toBe('sent')
    expect(bySeq.get(6)).toMatchObject({
      status: 'pending',
      attempts: 2,
      lastError: 'network',
      nextAttemptAt: '2026-12-30T10:05:00.000Z',
      sendId: 'send-meta',
    })
  })

  it('tras devolver las filas a la cola, el siguiente ciclo las sube en orden padre→hijo', async () => {
    const db = await openAccount(ACCOUNT_A)
    const parentUid = nextUid()
    const childUid = nextUid()
    await db.table('workouts').add({
      id: 1,
      uid: parentUid,
      startedAt: T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-29',
      notes: 'fallido',
    } as never)
    await db.table('workoutSets').add({
      id: 1,
      uid: childUid,
      workoutId: 1,
      exerciseId: 1,
      setNumber: 1,
      weightKg: 80,
      reps: 5,
      completed: true,
      isWarmup: false,
      createdAt: T0,
    } as never)
    const outbox = db.table('syncOutbox')
    const entries = (await outbox.toArray()) as SyncOutboxRow[]
    for (const entry of entries) {
      await outbox.put({ ...entry, status: 'failed', attempts: 4, lastError: 'parent_failed' })
    }
    expect(entries.map((e) => e.tableName).sort()).toEqual(['workoutSets', 'workouts'])

    const server = new FakeSyncServer({ now: () => new Date() })
    const push = createFakeSyncTransport(server)
    const pull = transportFor(server, ACCOUNT_A)
    const scheduler = createSyncScheduler({
      db,
      getSession: async () => SESSION_A,
      accountsEnabled: () => true,
      isOnline: () => true,
      isVisible: () => true,
      isActiveWorkout: () => false,
      isSessionValid: () => true,
      pushTransport: push,
      pullTransport: pull,
    })
    scheduler.start()
    await flush()
    await scheduler.retryFailed()
    await flush()
    // El motor sube primero al padre y recién con su confirmación manda al hijo.
    expect(push.calls.flatMap((call) => call.rows.map((r) => r.table))).toEqual([
      'workouts',
      'workoutSets',
    ])
    const after = (await outbox.toArray()) as SyncOutboxRow[]
    expect(after.every((entry) => entry.status === 'sent')).toBe(true)
    scheduler.stop()
  })
})
