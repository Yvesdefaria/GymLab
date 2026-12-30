// Propósito: LI9–L13/S11: con filas apartadas (parkedLocal), pendientes y tombstones presentes, restaurar una copia (sobrescribir) limpia las copias y encola el diff para que un push posterior suba el estado restaurado sin residuos; cerrar sesión conserva la cola y lo apartado (los motores se difieren) y reanudar la vacía; reset de fábrica bloqueado no toca nada y confirmado limpia todo.
// Cubre: F150 T4f (S11, L13, C5, 148.8) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/parkedLifecycle.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { BackupFile } from '@/data/maintenance/backupFormat'
import { exportBackup, importBackup } from '@/data/backup'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { createFactoryResetDefaultDeps, runFactoryReset } from '@/data/maintenance/reset'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import type { SyncOutboxRow, SyncPushRow, SyncStateRow } from '@/domain/sync'
import { closeOpened, openDbWithHooks } from '../../../helpers/sincronizacion/syncDb'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import { ACCOUNT_A, SERVER_NOW } from '../../../helpers/sincronizacion/pullFixtures'

type Row = Record<string, unknown>

const session = {
  userId: ACCOUNT_A,
  email: 'life@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}

const openPhone = (): Promise<GymLabDB> => openDbWithHooks(dbNameFor(ACCOUNT_A))

const rows = async <T = Row>(db: GymLabDB, table: string): Promise<T[]> =>
  (await db.table(table).toArray()) as T[]

const baseDeps = (db: GymLabDB) => ({
  db,
  getSession: async () => session,
  isSessionValid: () => true,
  isActiveWorkout: () => false,
  isReadOnly: () => false,
  isResetInProgress: () => false,
  isRestoreInProgress: () => false,
  accountsEnabled: () => true,
  now: () => new Date(),
  ownerId: 'life',
})

const makeWorkoutWithSet = async (db: GymLabDB): Promise<{ workout: Row; set: Row }> => {
  const wid = await db.table('workouts').add({
    id: 1,
    startedAt: '2026-12-01T10:00:00.000Z',
    finishedAt: '2026-12-01T11:00:00.000Z',
    routineId: null,
    routineDayId: null,
    localDate: '2026-12-01',
    notes: 'vivo',
  } as never)
  const workout = (await db.table('workouts').get(wid)) as Row
  const sid = await db.table('workoutSets').add({
    id: 1,
    workoutId: wid,
    exerciseId: 5,
    setNumber: 1,
    weightKg: 80,
    reps: 5,
    completed: true,
    isWarmup: false,
    createdAt: '2026-12-01T10:05:00.000Z',
  } as never)
  const set = (await db.table('workoutSets').get(sid)) as Row
  return { workout, set }
}

const deleteWorkoutLocally = async (db: GymLabDB, workoutId: number): Promise<void> => {
  await db.transaction('rw', ['workoutSets', 'workouts', 'sessionJournals'], async () => {
    await db.table('workoutSets').where('workoutId').equals(workoutId).delete()
    await db.table('workouts').delete(workoutId)
  })
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(SERVER_NOW.getTime()))
})

afterEach(async () => {
  vi.useRealTimers()
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('filas apartadas y pendientes en restauración, cierre de sesión y reset', () => {
  it('restaurar con filas apartadas y pendientes las limpia y el push posterior sube solo lo restaurado', async () => {
    const db = await openPhone()
    const port = createDexieMaintenance(db)
    const { workout } = await makeWorkoutWithSet(db)
    const backup = await exportBackup(port)
    await deleteWorkoutLocally(db, workout.id as number)
    const parkedBefore = (await rows<SyncStateRow>(db, 'syncState')).filter((s) => s.parkedLocal)
    expect(parkedBefore).toHaveLength(1)
    expect(await rows(db, 'syncTombstones')).toHaveLength(1)
    const pendingBefore = (await rows<SyncOutboxRow>(db, 'syncOutbox')).filter((e) => e.status === 'pending')
    expect(pendingBefore.some((e) => e.tableName === 'workoutSets' && e.op === 'upsert')).toBe(true)

    await importBackup(backup, { mode: 'replace' }, { port, steps: [] })

    expect((await rows<SyncStateRow>(db, 'syncState')).filter((s) => s.parkedLocal)).toEqual([])
    expect(await rows(db, 'syncTombstones')).toEqual([])
    const outbox = await rows<SyncOutboxRow>(db, 'syncOutbox')
    expect(outbox.filter((e) => e.status === 'pending').every((e) => e.op === 'upsert')).toBe(true)
    expect(outbox.some((e) => e.tableName === 'workouts' && e.status === 'pending')).toBe(true)
    expect(outbox.some((e) => e.tableName === 'workoutSets' && e.status === 'pending')).toBe(true)

    const server = new FakeSyncServer({ now: () => new Date(SERVER_NOW.getTime() + 60_000) })
    const deps = baseDeps(db)
    const pushed = await createPushEngine({
      ...deps,
      transport: { async push(r: SyncPushRow[]) { return server.push(ACCOUNT_A, r) } },
    }).push()
    expect(pushed.status, JSON.stringify(pushed)).toBe('done')
    const liveWorkouts = server.recordsFor(ACCOUNT_A).filter((r) => r.table === 'workouts' && !r.deleted)
    const liveSets = server.recordsFor(ACCOUNT_A).filter((r) => r.table === 'workoutSets' && !r.deleted)
    expect(liveWorkouts).toHaveLength(1)
    expect(liveSets).toHaveLength(1)
    expect(liveSets[0].data.workoutUid).toBe(liveWorkouts[0].uid)
    expect((await rows<SyncOutboxRow>(db, 'syncOutbox')).filter((e) => e.status === 'pending' || e.status === 'failed')).toEqual([])
  }, 30_000)

  it('restaurar una copia sin el hijo apartado no deja cola vieja que lo suba', async () => {
    const db = await openPhone()
    const port = createDexieMaintenance(db)
    const { workout } = await makeWorkoutWithSet(db)
    const backup = await exportBackup(port)
    await deleteWorkoutLocally(db, workout.id as number)
    // La copia restaurada no incluye la serie (solo el entreno).
    const withoutSet: BackupFile = {
      ...backup,
      tables: { ...backup.tables, workoutSets: [] },
    }
    await importBackup(withoutSet, { mode: 'replace' }, { port, steps: [] })
    const server = new FakeSyncServer({ now: () => new Date(SERVER_NOW.getTime() + 60_000) })
    const passed = await createPushEngine({
      ...baseDeps(db),
      transport: { async push(r: SyncPushRow[]) { return server.push(ACCOUNT_A, r) } },
    }).push()
    expect(passed.status).toBe('done')
    const sets = server.recordsFor(ACCOUNT_A).filter((r) => r.table === 'workoutSets' && !r.deleted)
    expect(sets).toEqual([])
    expect(server.recordsFor(ACCOUNT_A).filter((r) => r.table === 'workouts' && !r.deleted)).toHaveLength(1)
  }, 30_000)

  it('cerrar sesión con apartados y pendientes los conserva; al volver la sesión la cola se vacía', async () => {
    const db = await openPhone()
    const { workout } = await makeWorkoutWithSet(db)
    await deleteWorkoutLocally(db, workout.id as number)
    const statesBefore = await rows(db, 'syncState')
    const tombstonesBefore = await rows(db, 'syncTombstones')
    const outboxBefore = await rows<SyncOutboxRow>(db, 'syncOutbox')
    expect(statesBefore.some((s) => (s as unknown as SyncStateRow).parkedLocal)).toBe(true)
    expect(tombstonesBefore).toHaveLength(1)
    expect(outboxBefore.some((e) => e.status === 'pending')).toBe(true)

    const signedOut = { ...baseDeps(db), getSession: async () => null }
    const blockedPush = await createPushEngine(signedOut).push()
    expect(blockedPush.status).toBe('deferred')
    expect(blockedPush.reason).toBe('session_missing')
    const blockedPull = await createPullEngine(signedOut).pull()
    expect(blockedPull.status).toBe('deferred')
    expect(blockedPull.reason).toBe('session_missing')
    expect(await rows(db, 'syncState')).toEqual(statesBefore)
    expect(await rows(db, 'syncTombstones')).toEqual(tombstonesBefore)
    expect(await rows(db, 'syncOutbox')).toEqual(outboxBefore)

    const server = new FakeSyncServer({ now: () => new Date(SERVER_NOW.getTime() + 60_000) })
    const resumed = await createPushEngine({
      ...baseDeps(db),
      transport: { async push(r: SyncPushRow[]) { return server.push(ACCOUNT_A, r) } },
    }).push()
    expect(resumed.status, JSON.stringify(resumed)).toBe('done')
    expect((await rows<SyncOutboxRow>(db, 'syncOutbox')).filter((e) => e.status === 'pending' || e.status === 'failed')).toEqual([])
    const pulled = await createPullEngine({
      ...baseDeps(db),
      transport: { async pull(c: Record<string, number>, o: { limit: number }) { return server.pull(ACCOUNT_A, c, o.limit) } },
    }).pull()
    expect(pulled.status).toBe('done')
  }, 30_000)

  it('reset con sesión bloqueado no toca apartados/pendientes; confirmado limpia toda la base sin subir nada', async () => {
    const db = await openPhone()
    const port = createDexieMaintenance(db)
    const { workout } = await makeWorkoutWithSet(db)
    await deleteWorkoutLocally(db, workout.id as number)
    const snapshot = {
      state: await rows(db, 'syncState'),
      outbox: await rows(db, 'syncOutbox'),
      tombstones: await rows(db, 'syncTombstones'),
      workouts: await rows(db, 'workouts'),
      sets: await rows(db, 'workoutSets'),
    }
    const base = createFactoryResetDefaultDeps(port)
    const makeDeps = (upload: 'confirmed' | 'failed') => ({
      ...base,
      cancelNotifications: async () => {},
      resetStores: () => {},
      deleteBackups: async () => {},
      clearStorage: () => {},
      reload: () => {},
      readSession: async () => ({ activeAccountId: ACCOUNT_A, sessionActive: true }),
      ensureUploaded: async () => upload,
      hasOtherUnsyncedData: async () => false,
      beginWipe: () => {},
      endWipe: async () => {},
      cancelWipe: async () => {},
      signOutSession: async () => {},
      wipeDatabases: async () => {},
      clearStoredSession: async () => {},
    })
    const blocked = await runFactoryReset(makeDeps('failed'))
    expect(blocked).toEqual({ status: 'blocked', reason: 'upload-failed' })
    expect(await rows(db, 'syncState')).toEqual(snapshot.state)
    expect(await rows(db, 'syncOutbox')).toEqual(snapshot.outbox)
    expect(await rows(db, 'syncTombstones')).toEqual(snapshot.tombstones)
    expect(await rows(db, 'workouts')).toEqual(snapshot.workouts)

    const done = await runFactoryReset(makeDeps('confirmed'))
    expect(done).toEqual({ status: 'done' })
    for (const table of ['syncState', 'syncOutbox', 'syncTombstones', 'workouts', 'workoutSets']) {
      expect(await rows(db, table), table).toEqual([])
    }
  }, 30_000)
})
