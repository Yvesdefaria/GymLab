// Propósito: utilidades compartidas de las pruebas de bajada U5 (bases de cuenta, pull motor, filas de cable, semillas remotas y helpers de estado).
// Cubre: F150 U5 (S5) · Ejecutar: helper de tests de sincronizacion
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import { expect } from 'vitest'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { dbNameFor } from '@/domain/accountDb'
import type {
  SyncOutboxRow,
  SyncPullRetryState,
  SyncPushRow,
  SyncStateRow,
  SyncTombstoneRow,
} from '@/domain/sync'
import type { SyncPullRow, SyncPullTransport } from '@/domain/syncPull'
import { createPullEngine, type PullEngineDeps } from '@/data/sync/pull'
import { closeOpened, openDbWithHooks } from './syncDb'
import { FakeSyncServer } from './fakeSyncServer'

export const ACCOUNT_A = 'a1b2c3d4-1111-4222-8333-444444444444'
export const ACCOUNT_B = 'b1b2c3d4-2222-4222-8333-555555555555'
export const SESSION_A = {
  userId: ACCOUNT_A,
  email: 'pull@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}
export const SESSION_B = { ...SESSION_A, userId: ACCOUNT_B }
export const SERVER_NOW = new Date('2026-12-30T12:00:00.000Z')
export const ENGINE_NOW = new Date('2026-12-30T12:01:00.000Z')
export const T0 = '2026-12-01T10:00:00.000Z'
export const T1 = '2026-12-02T10:00:00.000Z'
export const T2 = '2026-12-03T10:00:00.000Z'
export const T3 = '2026-12-04T10:00:00.000Z'
export const T4 = '2026-12-05T10:00:00.000Z'

let uidCounter = 0
export const nextUid = (): string => {
  uidCounter += 1
  return `0193b0c4-7a11-7c3e-9a10-${String(uidCounter).padStart(12, '0')}`
}

export type Row = Record<string, unknown>

export const server = (now: () => Date = () => SERVER_NOW): FakeSyncServer =>
  new FakeSyncServer({ now })

export const openAccount = (accountId = ACCOUNT_A): Promise<GymLabDB> =>
  openDbWithHooks(dbNameFor(accountId))

export const closeAccountDbs = closeOpened

export const pushRemote = (
  srv: FakeSyncServer,
  rows: SyncPushRow[],
  userId = ACCOUNT_A,
): void => {
  const result = srv.push(userId, rows)
  for (const row of result.results) {
    expect(row.status, JSON.stringify(result.results)).toBe('applied')
  }
}

export const transportFor = (
  srv: FakeSyncServer,
  userId = ACCOUNT_A,
): SyncPullTransport => ({
  async pull(cursors, options) {
    return srv.pull(userId, cursors, options.limit)
  },
})

export const makePull = (
  db: GymLabDB,
  transport: SyncPullTransport,
  extra: Partial<PullEngineDeps> = {},
) =>
  createPullEngine({
    db,
    transport,
    getSession: async () => SESSION_A,
    isSessionValid: () => true,
    isActiveWorkout: () => false,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    accountsEnabled: () => true,
    now: () => ENGINE_NOW,
    ownerId: 'pull-tab',
    ...extra,
  })

export const pullTo = (
  srv: FakeSyncServer,
  extra: Partial<PullEngineDeps> & { db: GymLabDB },
  userId = ACCOUNT_A,
) => makePull(extra.db, transportFor(srv, userId), extra)

export const makeWire = (
  table: string,
  recordKey: string,
  data: Row,
  over: Partial<SyncPushRow> = {},
): SyncPushRow => ({
  table,
  record_key: recordKey,
  data,
  deleted: false,
  client_updated_at: T0,
  device: 'remoto',
  send_id: randomUUID(),
  ...over,
})

export const workoutWire = (
  uid: string,
  over: Partial<SyncPushRow> = {},
  data: Row = {},
): SyncPushRow =>
  makeWire(
    'workouts',
    uid,
    {
      uid,
      startedAt: T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'remoto',
      updatedAt: T0,
      ...data,
    },
    { uid, ...over },
  )

export const setWire = (
  uid: string,
  workoutUid: string,
  exerciseId: number,
  over: Partial<SyncPushRow> = {},
  data: Row = {},
): SyncPushRow =>
  makeWire(
    'workoutSets',
    uid,
    {
      uid,
      workoutUid,
      exerciseId,
      setNumber: 1,
      weightKg: 80,
      reps: 5,
      completed: true,
      isWarmup: false,
      createdAt: T0,
      updatedAt: T0,
      ...data,
    },
    { uid, ...over },
  )

export const weightWire = (
  localDate: string,
  weightKg: number,
  over: Partial<SyncPushRow> = {},
  data: Row = {},
): SyncPushRow =>
  makeWire(
    'bodyWeight',
    localDate,
    {
      localDate,
      weightKg,
      note: '',
      createdAt: T0,
      updatedAt: T0,
      ...data,
    },
    over,
  )

export const outboxRows = async (db: GymLabDB): Promise<SyncOutboxRow[]> =>
  (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
export const tombstoneRows = async (db: GymLabDB): Promise<SyncTombstoneRow[]> =>
  (await db.table('syncTombstones').toArray()) as SyncTombstoneRow[]
export const retryRows = async (db: GymLabDB): Promise<SyncPullRetryState[]> =>
  ((await db.table('syncState').toArray()) as SyncStateRow[])
    .map((row) => row.pullRetry)
    .filter((retry): retry is SyncPullRetryState => Boolean(retry))

export const rowsOf = async (db: GymLabDB, table: string): Promise<Row[]> =>
  (await db.table(table).toArray()) as Row[]

export const cursorOf = async (db: GymLabDB, table: string): Promise<number> =>
  ((await db.table('syncCursors').get(table)) as { revision: number } | undefined)?.revision ?? 0

export const seedLocal = async (db: GymLabDB, table: string, rows: Row[]): Promise<void> => {
  const { markRestoreTransaction } = await import('@/data/repositories/dexie/syncHooks')
  await db.transaction('rw', [table, 'syncOutbox', 'syncTombstones'], async (tx) => {
    markRestoreTransaction(tx)
    for (const row of rows) await db.table(table).put(row)
  })
  await db.table('syncOutbox').clear()
  await db.table('syncTombstones').clear()
}

export const rawPullRow = (
  over: Partial<SyncPullRow> & { table_name: string; record_key: string; revision: number },
): SyncPullRow => ({
  uid: null,
  data: {},
  deleted: false,
  deleted_at: null,
  client_updated_at: T0,
  server_updated_at: T0,
  ...over,
})
