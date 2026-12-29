// F150 U4: motor de subida de la outbox local por lotes padre->hijo contra el RPC
// sync_push. Sin pull, sin disparadores ni UI: lo invocan el puerto del reset y las
// pruebas/integraciones; los guards (interruptor, cuenta, entreno activo, solo
// lectura, reset/restauracion, sesion valida) se revisan antes de tocar la cola.
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { AuthSession } from '@/domain/auth'
import { isAccountDbName, isValidAccountId } from '@/domain/accountDb'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { STORAGE_KEYS } from '@/contracts/storage'
import { isSyncedMetaKey } from '@/domain/metaKeys'
import { identityKindOf, recordIdentity } from '@/domain/recordIdentity'
import {
  SYNC_CAPTURE_TABLES,
  SYNC_PUSH_MAX_BYTES,
  SYNC_PUSH_MAX_ROWS,
  SYNC_PUSH_ORDER,
  SYNC_SERVER_MAX_DATA_BYTES,
  SyncPushTransportError,
  buildSyncTombstoneData,
  buildSyncWireData,
  isLiveOutboxStatus,
  isPushOutboxEligible,
  newSyncSendId,
  resolveSyncWireTimestamps,
  serverJsonbByteLength,
  shouldSyncRow,
  syncRetryFailure,
  type SyncOutboxRow,
  type SyncPushCycleResult,
  type SyncPushCycleStatus,
  type SyncPushDeferredReason,
  type SyncPushRow,
  type SyncPushTransport,
  type SyncStateRow,
  type SyncTombstoneRow,
  type SyncWireLookup,
  type SyncWireReference,
} from '@/domain/sync'
import { isUserDataReadOnly } from '@/data/readOnlyGuard'
import { readResetInProgress } from '@/data/maintenance/resetStorage'
import { isRestoreInProgress } from '@/data/repositories/dexie/syncMarks'
import { currentSessionValidity } from '@/data/sessionRevalidation'

export interface PushEngineDeps {
  db: GymLabDB
  // Puerto de transporte; por defecto el adaptador Supabase (carga diferida).
  transport?: SyncPushTransport
  // Cuenta duena de la base; por defecto se deriva de GymLabDB__<userId>.
  accountId?: string
  now?: () => Date
  getSession?: () => Promise<AuthSession | null>
  isSessionValid?: (
    accountId: string,
    session: AuthSession | null,
    now: Date,
  ) => boolean | Promise<boolean>
  isActiveWorkout?: () => boolean
  isReadOnly?: () => boolean
  isResetInProgress?: () => boolean
  isRestoreInProgress?: () => boolean
  accountsEnabled?: () => boolean
  // Lock de runner unico entre pestanas (lease renovable; se recupera si vence).
  lockLeaseMs?: number
  ownerId?: string
  jitterMs?: () => number
  onConflict?: (info: { tableName: string; recordKey: string; clientUpdatedAt: string }) => void
}

export interface PushEngine {
  push(): Promise<SyncPushCycleResult>
}

type Row = Record<string, unknown>

interface OutboxSnapshot {
  seq?: number
  tableName: string
  recordKey: string
  uid?: string
  op: 'upsert' | 'delete'
  clientUpdatedAt: string
  deletedAt?: string
  status: SyncOutboxRow['status']
  attempts: number
  nextAttemptAt?: string
  lastError?: string
  lastAckedAt?: string
  version?: number
  sendId?: string
  createdAt: string
}

interface Candidate {
  key: string
  snapshot: OutboxSnapshot
  wire: SyncPushRow
  references: SyncWireReference[]
  done: boolean
}

interface Outcome {
  status: SyncPushCycleStatus
  reason?: SyncPushDeferredReason
  errorCode?: string
}

const ACCOUNT_DB_PREFIX = 'GymLabDB__'
const DEFAULT_LOCK_LEASE_MS = 60_000
const STATE_ROW = 'state'
const LOCK_ROW = 'lock'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const keyOf = (tableName: string, recordKey: string): string => tableName + '\u0000' + recordKey
const tableOrder = new Map<string, number>(SYNC_PUSH_ORDER.map((table, index) => [table, index]))

const accountIdFromDbName = (name: string): string | null => {
  if (!isAccountDbName(name)) return null
  const id = name.slice(ACCOUNT_DB_PREFIX.length)
  return isValidAccountId(id) ? id.toLowerCase() : null
}

const newDeviceId = (): string => {
  const cryptoObj = globalThis.crypto as { randomUUID?: () => string } | undefined
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID().slice(0, 64)
  return ('dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)).slice(0, 64)
}

const newOwnerId = (): string =>
  'owner-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)

const readActiveWorkoutFromStorage = (): boolean => {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEYS.activeWorkout)
    if (!raw) return false
    const parsed = JSON.parse(raw) as { state?: { startedAt?: unknown } } | null
    const startedAt = parsed?.state?.startedAt
    return typeof startedAt === 'string' && startedAt !== ''
  } catch {
    return false
  }
}

const defaultGetSession = async (): Promise<AuthSession | null> => {
  const { authRepo } = await import('@/data/repositories/authRepo')
  return authRepo.getSession()
}

const defaultIsSessionValid = async (
  accountId: string,
  session: AuthSession | null,
): Promise<boolean> => {
  if (!session) return false
  return currentSessionValidity(accountId).state !== 'expired'
}

const defaultTransport: SyncPushTransport = {
  async push(rows, options) {
    const { pushSyncRowsWithAuthRepo } = await import('./supabaseTransport')
    return pushSyncRowsWithAuthRepo(rows, options)
  },
}

const asOutbox = (value: unknown): SyncOutboxRow | undefined =>
  value && typeof value === 'object' ? (value as SyncOutboxRow) : undefined

const snapshotOf = (entry: SyncOutboxRow): OutboxSnapshot => ({
  seq: entry.seq,
  tableName: entry.tableName,
  recordKey: entry.recordKey,
  uid: entry.uid,
  op: entry.op,
  clientUpdatedAt: entry.clientUpdatedAt,
  deletedAt: entry.deletedAt,
  status: entry.status,
  attempts: entry.attempts,
  nextAttemptAt: entry.nextAttemptAt,
  lastError: entry.lastError,
  lastAckedAt: entry.lastAckedAt,
  version: entry.version,
  sendId: entry.sendId,
  createdAt: entry.createdAt,
})

const sameOutboxSnapshot = (snapshot: OutboxSnapshot, current: SyncOutboxRow): boolean =>
  snapshot.seq === current.seq &&
  snapshot.tableName === current.tableName &&
  snapshot.recordKey === current.recordKey &&
  (snapshot.uid ?? null) === (current.uid ?? null) &&
  snapshot.op === current.op &&
  snapshot.clientUpdatedAt === current.clientUpdatedAt &&
  (snapshot.deletedAt ?? null) === (current.deletedAt ?? null) &&
  snapshot.status === current.status &&
  snapshot.attempts === current.attempts &&
  (snapshot.nextAttemptAt ?? null) === (current.nextAttemptAt ?? null) &&
  (snapshot.lastError ?? null) === (current.lastError ?? null) &&
  (snapshot.lastAckedAt ?? null) === (current.lastAckedAt ?? null) &&
  (snapshot.version ?? 0) === (current.version ?? 0) &&
  (snapshot.sendId ?? null) === (current.sendId ?? null) &&
  snapshot.createdAt === current.createdAt

const outboxTable = (db: GymLabDB) => db.table('syncOutbox')
const tombstoneTable = (db: GymLabDB) => db.table('syncTombstones')
const stateTable = (db: GymLabDB) => db.table('syncState')

const readOutboxEntry = async (
  db: GymLabDB,
  snapshot: Pick<OutboxSnapshot, 'seq' | 'tableName' | 'recordKey'>,
): Promise<SyncOutboxRow | undefined> => {
  if (snapshot.seq !== undefined) {
    const bySeq = asOutbox(await outboxTable(db).get(snapshot.seq))
    if (bySeq) return bySeq
  }
  return asOutbox(
    await outboxTable(db)
      .where('[tableName+recordKey]')
      .equals([snapshot.tableName, snapshot.recordKey])
      .first(),
  )
}

const acquirePushLock = async (
  db: GymLabDB,
  ownerId: string,
  leaseMs: number,
  rawNowMs: number,
): Promise<{ acquired: boolean; nowMs: number; deviceId: string }> =>
  db.transaction('rw', stateTable(db), async () => {
    const state = (await stateTable(db).get(STATE_ROW)) as SyncStateRow | undefined
    const priorClock =
      typeof state?.clockMs === 'number' && Number.isFinite(state.clockMs) ? state.clockMs : 0
    const effective = Math.max(rawNowMs, priorClock)
    const deviceId = state?.deviceId ?? newDeviceId()
    const currentState: SyncStateRow = { ...(state ?? { key: STATE_ROW }), key: STATE_ROW, deviceId, clockMs: effective }
    const lock = (await stateTable(db).get(LOCK_ROW)) as SyncStateRow | undefined
    const expiresMs = lock?.lockExpiresAt ? Date.parse(lock.lockExpiresAt) : Number.NaN
    if (
      lock?.lockOwner &&
      lock.lockOwner !== ownerId &&
      Number.isFinite(expiresMs) &&
      expiresMs > effective
    ) {
      return { acquired: false, nowMs: effective, deviceId }
    }
    await stateTable(db).put(currentState)
    await stateTable(db).put({
      key: LOCK_ROW,
      lockOwner: ownerId,
      lockExpiresAt: new Date(effective + leaseMs).toISOString(),
    } as SyncStateRow)
    return { acquired: true, nowMs: effective, deviceId }
  })

const renewPushLock = async (
  db: GymLabDB,
  ownerId: string,
  leaseMs: number,
  rawNowMs: number,
): Promise<number | null> =>
  db.transaction('rw', stateTable(db), async () => {
    const state = (await stateTable(db).get(STATE_ROW)) as SyncStateRow | undefined
    const priorClock =
      typeof state?.clockMs === 'number' && Number.isFinite(state.clockMs) ? state.clockMs : 0
    const effective = Math.max(rawNowMs, priorClock)
    const lock = (await stateTable(db).get(LOCK_ROW)) as SyncStateRow | undefined
    if (!lock || lock.lockOwner !== ownerId) return null
    await stateTable(db).put({
      ...lock,
      key: LOCK_ROW,
      lockOwner: ownerId,
      lockExpiresAt: new Date(effective + leaseMs).toISOString(),
    } as SyncStateRow)
    await stateTable(db).put({ ...(state ?? { key: STATE_ROW }), key: STATE_ROW, clockMs: effective } as SyncStateRow)
    return effective
  })

const releasePushLock = async (db: GymLabDB, ownerId: string): Promise<void> => {
  try {
    await db.transaction('rw', stateTable(db), async () => {
      const lock = (await stateTable(db).get(LOCK_ROW)) as SyncStateRow | undefined
      if (lock?.lockOwner === ownerId) await stateTable(db).delete(LOCK_ROW)
    })
  } catch {
    // La base puede haberse cerrado a mitad del cierre de la pestana; el lease vence igual.
  }
}

const saveFinalState = async (
  db: GymLabDB,
  patch: { status: string; lastError?: string; clearError?: boolean; lastSyncAt?: string; clockMs: number },
): Promise<void> => {
  try {
    await db.transaction('rw', stateTable(db), async () => {
      const current = (await stateTable(db).get(STATE_ROW)) as SyncStateRow | undefined
      const next: SyncStateRow = {
        ...(current ?? { key: STATE_ROW, deviceId: newDeviceId() }),
        key: STATE_ROW,
        status: patch.status,
        clockMs: Math.max(
          patch.clockMs,
          typeof current?.clockMs === 'number' && Number.isFinite(current.clockMs) ? current.clockMs : 0,
        ),
      }
      if (patch.lastError !== undefined) next.lastError = patch.lastError
      else if (patch.clearError) delete next.lastError
      if (patch.lastSyncAt !== undefined) next.lastSyncAt = patch.lastSyncAt
      await stateTable(db).put(next)
    })
  } catch {
    // Estado best-effort: no cambia el resultado de la subida ya confirmada.
  }
}

const countLiveOutbox = async (db: GymLabDB): Promise<number> => {
  try {
    const rows = (await outboxTable(db).toArray()) as SyncOutboxRow[]
    return rows.filter((row) => isLiveOutboxStatus(row.status)).length
  } catch {
    return 0
  }
}

const checkStaticGuards = (
  deps: PushEngineDeps,
  db: GymLabDB,
): SyncPushDeferredReason | null => {
  const accounts = deps.accountsEnabled ?? accountsUiEnabled
  if (!accounts()) return 'accounts_disabled'
  if (!accountIdFromDbName(db.name)) return 'not_account_db'
  const reset = deps.isResetInProgress ?? readResetInProgress
  if (reset()) return 'reset_in_progress'
  const restore = deps.isRestoreInProgress ?? isRestoreInProgress
  if (restore()) return 'restore_in_progress'
  const readOnly = deps.isReadOnly ?? isUserDataReadOnly
  if (readOnly()) return 'read_only'
  const active = deps.isActiveWorkout ?? readActiveWorkoutFromStorage
  if (active()) return 'active_workout'
  return null
}

const checkSessionGuard = async (
  deps: PushEngineDeps,
  accountId: string,
  now: Date,
): Promise<SyncPushDeferredReason | null> => {
  const getSession = deps.getSession ?? defaultGetSession
  let session: AuthSession | null
  try {
    session = await getSession()
  } catch {
    return 'session_unavailable'
  }
  if (!session) return 'session_missing'
  if (session.userId.toLowerCase() !== accountId.toLowerCase()) return 'session_mismatch'
  const valid = deps.isSessionValid ?? defaultIsSessionValid
  try {
    if (!(await valid(accountId, session, now))) return 'session_expired'
  } catch {
    return 'session_expired'
  }
  return null
}

const getLocalRowByRecordKey = async (
  db: GymLabDB,
  table: string,
  recordKey: string,
): Promise<Row | undefined> => {
  const kind = identityKindOf(table)
  const dexieTable = db.table(table)
  let row: unknown
  switch (kind) {
    case 'uid':
      row = await dexieTable.where('uid').equals(recordKey).first()
      break
    case 'local_date':
      row = await dexieTable.where('localDate').equals(recordKey).first()
      break
    case 'singleton':
      row = await dexieTable.get(1)
      break
    case 'exercise_note': {
      const match = /^ex:(\d{1,9})$/.exec(recordKey)
      if (!match) return undefined
      row = await dexieTable.get(Number(match[1]))
      break
    }
    case 'meta_key':
      row = await dexieTable.get(recordKey)
      break
    case 'claim_key':
      row = await dexieTable.where('claimKey').equals(recordKey).first()
      break
    case 'supplement':
      if (recordKey.startsWith('seed:')) {
        const rows = (await dexieTable.toArray()) as Row[]
        row = rows.find((candidate) => recordIdentity('supplements', candidate) === recordKey)
      } else {
        row = await dexieTable.where('uid').equals(recordKey).first()
      }
      break
    default:
      return undefined
  }
  return row && typeof row === 'object' ? (row as Row) : undefined
}

const loadLookup = async (db: GymLabDB, candidates: SyncOutboxRow[]): Promise<SyncWireLookup> => {
  const tables = new Set<string>()
  for (const entry of candidates) {
    switch (entry.tableName) {
      case 'workoutSets':
        tables.add('workouts')
        tables.add('exercises')
        break
      case 'sessionJournals':
        tables.add('workouts')
        break
      case 'routineItems':
        tables.add('routineDays')
        tables.add('routines')
        tables.add('exercises')
        break
      case 'routineDays':
        tables.add('routines')
        break
      case 'workouts':
      case 'activeProgram':
        tables.add('routines')
        tables.add('routineDays')
        break
      case 'exerciseNotes':
        tables.add('exercises')
        break
      case 'mealEntries':
        tables.add('foods')
        break
      default:
        break
    }
  }
  const loaded = new Map<string, Row[]>()
  await Promise.all(
    [...tables].map(async (table) => {
      loaded.set(table, (await db.table(table).toArray()) as Row[])
    }),
  )
  const mapById = (table: string): Map<number, Row> => {
    const map = new Map<number, Row>()
    for (const row of loaded.get(table) ?? []) {
      if (typeof row.id === 'number') map.set(row.id, row)
    }
    return map
  }
  const exercises = mapById('exercises')
  const workouts = mapById('workouts')
  const routines = mapById('routines')
  const routineDays = mapById('routineDays')
  const foods = mapById('foods')
  return {
    exercise: (id) => {
      const row = exercises.get(id)
      if (!row) return undefined
      return {
        slug: typeof row.slug === 'string' && row.slug !== '' ? row.slug : undefined,
      }
    },
    workout: (id) => {
      const row = workouts.get(id)
      if (!row) return undefined
      return { uid: typeof row.uid === 'string' ? row.uid : undefined }
    },
    routine: (id) => {
      const row = routines.get(id)
      if (!row) return undefined
      return {
        id: typeof row.id === 'number' ? row.id : undefined,
        uid: typeof row.uid === 'string' ? row.uid : undefined,
        slug: typeof row.slug === 'string' ? row.slug : undefined,
        isCustom: row.isCustom === true,
      }
    },
    routineDay: (id) => {
      const row = routineDays.get(id)
      if (!row) return undefined
      return {
        id: typeof row.id === 'number' ? row.id : undefined,
        uid: typeof row.uid === 'string' ? row.uid : undefined,
        dayIndex: typeof row.dayIndex === 'number' ? row.dayIndex : undefined,
        routineId: typeof row.routineId === 'number' ? row.routineId : undefined,
      }
    },
    food: (id) => {
      const row = foods.get(id)
      if (!row) return undefined
      return { uid: typeof row.uid === 'string' ? row.uid : undefined }
    },
  }
}

const validWireUid = (value: unknown): string | undefined =>
  typeof value === 'string' && UUID_RE.test(value) ? value : undefined

// Tolera errores de transporte que no sean la clase tipada (p. ej. HTTP 413 o
// batch_too_large desde un adaptador mínimo) y prioriza el estado HTTP (D3).
const normalizeTransportError = (error: unknown): SyncPushTransportError => {
  if (error instanceof SyncPushTransportError) return error
  const record = typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {}
  const status =
    typeof record.status === 'number'
      ? record.status
      : typeof record.statusCode === 'number'
        ? record.statusCode
        : undefined
  const code =
    typeof record.code === 'string'
      ? record.code
      : typeof record.error_code === 'string'
        ? record.error_code
        : undefined
  const message = String(record.message ?? (typeof error === 'string' ? error : '')).toLowerCase()
  const name = typeof record.name === 'string' ? record.name : ''
  const isOfflineNavigator = (): boolean =>
    typeof navigator !== 'undefined' && navigator.onLine === false
  if (status === 401 || status === 403) return new SyncPushTransportError('unauthorized', 'unauthorized')
  if (status === 413) return new SyncPushTransportError('too_large', 'batch_too_large')
  if (status === 429) return new SyncPushTransportError('server', 'rate_limit')
  if (status === 0) {
    return isOfflineNavigator()
      ? new SyncPushTransportError('offline', 'offline')
      : new SyncPushTransportError('network', 'network')
  }
  if (code === '28000' || code === '42501') {
    return new SyncPushTransportError('unauthorized', 'unauthorized')
  }
  if (code === '54000' || message.includes('quota_exceeded')) {
    return new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
  }
  if (message.includes('batch_too_large')) {
    return new SyncPushTransportError('too_large', 'batch_too_large')
  }
  if (message.includes('invalid_batch')) {
    return new SyncPushTransportError('invalid_batch', 'invalid_batch')
  }
  if (status !== undefined && status >= 500) {
    return new SyncPushTransportError('server', 'http_' + String(status))
  }
  if (status === undefined) {
    if (
      /unauthorized|not authenticated|jwt|token|refresh_token|permission denied/.test(message)
    ) {
      return new SyncPushTransportError('unauthorized', 'unauthorized')
    }
    if (message.includes('offline')) return new SyncPushTransportError('offline', 'offline')
    if (
      message.includes('network') ||
      message.includes('failed to fetch') ||
      name === 'TypeError' ||
      name === 'AuthRetryableFetchError' ||
      name === 'AbortError'
    ) {
      return new SyncPushTransportError('network', 'network')
    }
    return new SyncPushTransportError('server', 'transport_error')
  }
  if (
    /unauthorized|not authenticated|jwt|token|refresh_token|permission denied/.test(message)
  ) {
    return new SyncPushTransportError('unauthorized', 'unauthorized')
  }
  if (status >= 400) return new SyncPushTransportError('server', 'http_' + String(status))
  return new SyncPushTransportError('server', 'transport_error')
}

const ensureSendIdForEntry = async (
  db: GymLabDB,
  entry: SyncOutboxRow,
): Promise<SyncOutboxRow | undefined> => {
  if (typeof entry.sendId === 'string' && entry.sendId !== '') return entry
  return db.transaction('rw', outboxTable(db), async () => {
    const current = await readOutboxEntry(db, entry)
    if (!current) return undefined
    if (typeof current.sendId === 'string' && current.sendId !== '') return current
    if (!sameOutboxSnapshot(snapshotOf(entry), current)) return undefined
    const updated: SyncOutboxRow = { ...current, sendId: newSyncSendId() }
    await outboxTable(db).put(updated)
    return updated
  })
}

const buildCandidate = async (
  db: GymLabDB,
  snapshot: OutboxSnapshot,
  deviceId: string,
  lookup: SyncWireLookup,
): Promise<{ kind: 'ok'; candidate: Candidate } | { kind: 'failed'; reason: string } | { kind: 'skipped' }> => {
  const table = snapshot.tableName
  if (!(SYNC_CAPTURE_TABLES as readonly string[]).includes(table)) {
    return { kind: 'failed', reason: 'invalid_table' }
  }
  if (identityKindOf(table) === undefined) return { kind: 'failed', reason: 'invalid_table' }
  if (table === 'meta' && !isSyncedMetaKey(snapshot.recordKey)) {
    return { kind: 'failed', reason: 'invalid_key' }
  }
  const timestamps = resolveSyncWireTimestamps(snapshot)
  if (!timestamps) return { kind: 'failed', reason: 'invalid_fields' }
  const sendId = typeof snapshot.sendId === 'string' && snapshot.sendId !== '' ? snapshot.sendId : undefined
  if (!sendId) return { kind: 'failed', reason: 'invalid_fields' }
  const kind = identityKindOf(table)

  if (snapshot.op === 'delete') {
    const tombstone = (await tombstoneTable(db).get([table, snapshot.recordKey])) as
      | SyncTombstoneRow
      | undefined
    const current = await readOutboxEntry(db, snapshot)
    if (!current || !sameOutboxSnapshot(snapshot, current)) return { kind: 'skipped' }
    const data = buildSyncTombstoneData(table, snapshot.recordKey, tombstone?.data)
    if (serverJsonbByteLength(data) > SYNC_SERVER_MAX_DATA_BYTES) {
      return { kind: 'failed', reason: 'invalid_data' }
    }
    let rowUid: string | undefined
    if (kind === 'uid') {
      rowUid =
        validWireUid(snapshot.uid) ??
        validWireUid(tombstone?.uid) ??
        validWireUid(snapshot.recordKey)
      if (!rowUid) return { kind: 'failed', reason: 'unresolved_reference' }
    } else if (table !== 'profile') {
      rowUid = validWireUid(snapshot.uid) ?? validWireUid(tombstone?.uid)
    }
    const wire: SyncPushRow = {
      table,
      record_key: snapshot.recordKey,
      ...(rowUid ? { uid: rowUid } : {}),
      data,
      deleted: true,
      client_updated_at: timestamps.clientUpdatedAt,
      deleted_at: timestamps.deletedAt ?? timestamps.clientUpdatedAt,
      device: deviceId,
      send_id: sendId,
    }
    return {
      kind: 'ok',
      candidate: { key: keyOf(table, snapshot.recordKey), snapshot, wire, references: [], done: false },
    }
  }

  if (table === 'meta' && !isSyncedMetaKey(snapshot.recordKey)) {
    return { kind: 'failed', reason: 'invalid_key' }
  }
  const row = await getLocalRowByRecordKey(db, table, snapshot.recordKey)
  const current = await readOutboxEntry(db, snapshot)
  if (!current || !sameOutboxSnapshot(snapshot, current)) return { kind: 'skipped' }
  if (!row) return { kind: 'failed', reason: 'missing_row' }
  if (!shouldSyncRow(table, row)) return { kind: 'failed', reason: 'non_syncable' }
  const built = buildSyncWireData(table, row, lookup)
  if (!built.ok) return { kind: 'failed', reason: built.reason }
  if (serverJsonbByteLength(built.data) > SYNC_SERVER_MAX_DATA_BYTES) {
    return { kind: 'failed', reason: 'invalid_data' }
  }

  let rowUid: string | undefined
  if (kind === 'uid') {
    rowUid = validWireUid(row.uid) ?? validWireUid(snapshot.uid) ?? validWireUid(snapshot.recordKey)
    if (!rowUid && typeof (row.uid ?? snapshot.uid) === 'string') {
      // Deja que el servidor rechace un uid no UUID en lugar de inventar identidad.
      rowUid = String(row.uid ?? snapshot.uid)
    }
    if (!rowUid) return { kind: 'failed', reason: 'unresolved_reference' }
  } else if (table !== 'profile') {
    rowUid = validWireUid(snapshot.uid) ?? validWireUid(row.uid)
  }

  const wire: SyncPushRow = {
    table,
    record_key: snapshot.recordKey,
    ...(rowUid ? { uid: rowUid } : {}),
    data: built.data,
    deleted: false,
    client_updated_at: timestamps.clientUpdatedAt,
    device: deviceId,
    send_id: sendId,
  }
  return {
    kind: 'ok',
    candidate: {
      key: keyOf(table, snapshot.recordKey),
      snapshot,
      wire,
      references: built.references,
      done: false,
    },
  }
}

const markFailedIfUnchanged = async (
  db: GymLabDB,
  snapshot: OutboxSnapshot,
  reason: string,
): Promise<boolean> =>
  db.transaction('rw', outboxTable(db), async () => {
    const current = await readOutboxEntry(db, snapshot)
    if (!current || !sameOutboxSnapshot(snapshot, current)) return false
    const next: SyncOutboxRow = { ...current, status: 'failed', lastError: reason }
    delete next.nextAttemptAt
    await outboxTable(db).put(next)
    return true
  })

const applyRetryFailure = async (
  db: GymLabDB,
  snapshot: OutboxSnapshot,
  code: string,
  now: Date,
  jitterMs: number,
): Promise<'retry' | 'failed' | 'skipped'> =>
  db.transaction('rw', outboxTable(db), async () => {
    const current = await readOutboxEntry(db, snapshot)
    if (!current || !sameOutboxSnapshot(snapshot, current)) return 'skipped'
    const retry = syncRetryFailure(current, code, now, jitterMs)
    const next: SyncOutboxRow = {
      ...current,
      status: retry.status,
      attempts: retry.attempts,
      lastError: retry.lastError,
    }
    if (retry.nextAttemptAt) next.nextAttemptAt = retry.nextAttemptAt
    else delete next.nextAttemptAt
    await outboxTable(db).put(next)
    return retry.status === 'failed' ? 'failed' : 'retry'
  })

const referenceState = async (
  db: GymLabDB,
  references: SyncWireReference[],
  confirmedKeys: Set<string>,
): Promise<'ready' | 'waiting' | 'blocked'> => {
  let waiting = false
  for (const ref of references) {
    const key = keyOf(ref.tableName, ref.recordKey)
    if (confirmedKeys.has(key)) continue
    const entry = asOutbox(
      await outboxTable(db)
        .where('[tableName+recordKey]')
        .equals([ref.tableName, ref.recordKey])
        .first(),
    )
    if (!entry || !isLiveOutboxStatus(entry.status)) continue
    if (entry.status === 'failed' && entry.nextAttemptAt === undefined) return 'blocked'
    waiting = true
  }
  return waiting ? 'waiting' : 'ready'
}

const orderedEntries = (entries: SyncOutboxRow[]): SyncOutboxRow[] =>
  entries.slice().sort((a, b) => {
    const orderDiff =
      (tableOrder.get(a.tableName) ?? SYNC_PUSH_ORDER.length) -
      (tableOrder.get(b.tableName) ?? SYNC_PUSH_ORDER.length)
    if (orderDiff !== 0) return orderDiff
    return (a.seq ?? 0) - (b.seq ?? 0)
  })

const requeueParentFailedChildren = async (
  db: GymLabDB,
  acceptedKeys: Set<string>,
  lookup: SyncWireLookup,
  deviceId: string,
): Promise<SyncOutboxRow[]> => {
  const failed = (await outboxTable(db).where('status').equals('failed').toArray()) as SyncOutboxRow[]
  const parentFailed = orderedEntries(failed.filter((entry) => entry.lastError === 'parent_failed'))
  const requeued: SyncOutboxRow[] = []
  for (const entry of parentFailed) {
    const normalized = await ensureSendIdForEntry(db, entry)
    if (!normalized) continue
    const snapshot = snapshotOf(normalized)
    const built = await buildCandidate(db, snapshot, deviceId, lookup)
    if (built.kind !== 'ok') continue
    const refs = built.candidate.references
    if (!refs.some((ref) => acceptedKeys.has(keyOf(ref.tableName, ref.recordKey)))) continue
    let blockedByOther = false
    for (const ref of refs) {
      if (acceptedKeys.has(keyOf(ref.tableName, ref.recordKey))) continue
      const parent = asOutbox(
        await outboxTable(db)
          .where('[tableName+recordKey]')
          .equals([ref.tableName, ref.recordKey])
          .first(),
      )
      if (parent && parent.status === 'failed' && parent.nextAttemptAt === undefined) {
        blockedByOther = true
        break
      }
    }
    if (blockedByOther) continue
    const updated = await db.transaction('rw', outboxTable(db), async () => {
      const current = await readOutboxEntry(db, snapshot)
      if (!current || !sameOutboxSnapshot(snapshot, current)) return undefined
      const next: SyncOutboxRow = { ...current, status: 'pending', attempts: 0 }
      delete next.nextAttemptAt
      delete next.lastError
      await outboxTable(db).put(next)
      return next
    })
    if (updated) requeued.push(updated)
  }
  return requeued
}

const runPush = async (deps: PushEngineDeps): Promise<SyncPushCycleResult> => {
  const db = deps.db
  const nowFn = deps.now ?? (() => new Date())
  const rawNow = (): number => {
    const ms = nowFn().getTime()
    return Number.isFinite(ms) ? Math.floor(ms) : Date.now()
  }
  const initialRaw = rawNow()

  const staticGuard = checkStaticGuards(deps, db)
  if (staticGuard) {
    return { status: 'deferred', reason: staticGuard, pushed: 0, failed: 0, remaining: 0 }
  }
  const derivedAccountId = accountIdFromDbName(db.name)
  if (!derivedAccountId || !isValidAccountId(derivedAccountId)) {
    return { status: 'deferred', reason: 'not_account_db', pushed: 0, failed: 0, remaining: 0 }
  }
  if (deps.accountId && deps.accountId.toLowerCase() !== derivedAccountId) {
    return { status: 'deferred', reason: 'not_account_db', pushed: 0, failed: 0, remaining: 0 }
  }
  const accountId = derivedAccountId
  const sessionGuard = await checkSessionGuard(deps, accountId, new Date(initialRaw))
  if (sessionGuard) {
    return { status: 'deferred', reason: sessionGuard, pushed: 0, failed: 0, remaining: 0 }
  }

  const ownerId = deps.ownerId ?? newOwnerId()
  const leaseMs = deps.lockLeaseMs ?? DEFAULT_LOCK_LEASE_MS
  const acquired = await acquirePushLock(db, ownerId, leaseMs, initialRaw)
  if (!acquired.acquired) {
    return {
      status: 'in_progress',
      pushed: 0,
      failed: 0,
      remaining: await countLiveOutbox(db),
    }
  }

  let highestMs = acquired.nowMs
  const tick = (): number => {
    highestMs = Math.max(highestMs, rawNow())
    return highestMs
  }
  const deviceId = acquired.deviceId
  const transport = deps.transport ?? defaultTransport
  const jitterMs = (): number =>
    deps.jitterMs ? Math.max(0, deps.jitterMs()) : Math.floor(Math.random() * 5_000)

  const confirmedKeys = new Set<string>()
  const counts = { pushed: 0, failed: 0 }
  let didCommunicate = false
  let outcome: Outcome = { status: 'done' }

  try {
    const initialEntries = (await outboxTable(db).toArray()) as SyncOutboxRow[]
    const selectionNow = new Date(tick()).toISOString()
    const eligible = orderedEntries(
      initialEntries.filter((entry) => isPushOutboxEligible(entry, selectionNow)),
    )
    const lookup = await loadLookup(db, initialEntries)
    const candidates: Candidate[] = []
    for (const entry of eligible) {
      const normalized = await ensureSendIdForEntry(db, entry)
      if (!normalized) continue
      const snapshot = snapshotOf(normalized)
      const built = await buildCandidate(db, snapshot, deviceId, lookup)
      if (built.kind === 'skipped') continue
      if (built.kind === 'failed') {
        if (await markFailedIfUnchanged(db, snapshot, built.reason)) counts.failed += 1
        continue
      }
      candidates.push(built.candidate)
    }

    const runtimeGuard = async (): Promise<Outcome | null> => {
      const reason = checkStaticGuards(deps, db)
      if (reason) return { status: 'deferred', reason }
      const sessionReason = await checkSessionGuard(deps, accountId, new Date(tick()))
      if (sessionReason) return { status: 'deferred', reason: sessionReason }
      const renewed = await renewPushLock(db, ownerId, leaseMs, tick())
      if (renewed === null) return { status: 'deferred', reason: 'lock_lost' }
      highestMs = Math.max(highestMs, renewed)
      return null
    }

    const markBatchFailed = async (items: Candidate[], reason: string): Promise<void> => {
      for (const item of items) {
        if (await markFailedIfUnchanged(db, item.snapshot, reason)) counts.failed += 1
        item.done = true
      }
    }

    const retryBatch = async (items: Candidate[], code: string): Promise<void> => {
      const now = new Date(tick())
      for (const item of items) {
        const result = await applyRetryFailure(db, item.snapshot, code, now, jitterMs())
        if (result === 'failed') counts.failed += 1
        item.done = true
      }
    }

    const processResponse = async (
      items: Candidate[],
      response: { results?: unknown },
    ): Promise<void> => {
      const results = Array.isArray(response?.results) ? response.results : []
      const byIndex = new Map<number, { status?: unknown; reason?: unknown }>()
      for (const raw of results) {
        if (!raw || typeof raw !== 'object') continue
        const item = raw as { index?: unknown; status?: unknown; reason?: unknown }
        if (typeof item.index === 'number') byIndex.set(item.index, item)
      }
      const processedAt = new Date(tick()).toISOString()
      const acceptedKeys = new Set<string>()
      await db.transaction('rw', [outboxTable(db), tombstoneTable(db)], async () => {
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i]
          const result = byIndex.get(i + 1)
          const current = await readOutboxEntry(db, item.snapshot)
          const unchanged = current !== undefined && sameOutboxSnapshot(item.snapshot, current)
          const status = result?.status
          if (status === 'applied' || status === 'stale') {
            confirmedKeys.add(item.key)
            acceptedKeys.add(item.key)
            if (status === 'stale' && deps.onConflict) {
              deps.onConflict({
                tableName: item.snapshot.tableName,
                recordKey: item.snapshot.recordKey,
                clientUpdatedAt: item.snapshot.clientUpdatedAt,
              })
            }
            if (!unchanged || !current) {
              // El servidor confirmó una versión que ya fue reemplazada en la outbox:
              // se conserva el cambio nuevo y se sube el piso de hora para que gane en
              // el próximo envío (incluso si cayó en el mismo milisegundo).
              if (current && isLiveOutboxStatus(current.status)) {
                const sentMs = Date.parse(item.wire.client_updated_at)
                const prevMs = current.lastAckedAt ? Date.parse(current.lastAckedAt) : Number.NaN
                if (Number.isFinite(sentMs) && (!Number.isFinite(prevMs) || sentMs > prevMs)) {
                  await outboxTable(db).put({ ...current, lastAckedAt: item.wire.client_updated_at })
                }
              }
              continue
            }
            const next: SyncOutboxRow = {
              ...current,
              status: 'sent',
              attempts: 0,
              lastAckedAt: item.wire.client_updated_at,
            }
            delete next.nextAttemptAt
            delete next.lastError
            await outboxTable(db).put(next)
            counts.pushed += 1
            if (current.op === 'delete') {
              const stone = (await tombstoneTable(db).get([
                current.tableName,
                current.recordKey,
              ])) as SyncTombstoneRow | undefined
              if (stone) await tombstoneTable(db).put({ ...stone, pushedAt: processedAt })
            }
            continue
          }
          if (status === 'rejected') {
            const reason =
              typeof result?.reason === 'string' && result.reason !== '' ? result.reason : 'rejected'
            if (!unchanged || !current) continue
            const next: SyncOutboxRow = { ...current, status: 'failed', lastError: reason }
            delete next.nextAttemptAt
            await outboxTable(db).put(next)
            counts.failed += 1
            continue
          }
          // Resultado faltante o desconocido: no se marca sent; se reintenta con backoff.
          if (!unchanged || !current) continue
          const retry = syncRetryFailure(current, 'invalid_response', new Date(tick()), jitterMs())
          const next: SyncOutboxRow = {
            ...current,
            status: retry.status,
            attempts: retry.attempts,
            lastError: retry.lastError,
          }
          if (retry.nextAttemptAt) next.nextAttemptAt = retry.nextAttemptAt
          else delete next.nextAttemptAt
          await outboxTable(db).put(next)
          if (retry.status === 'failed') counts.failed += 1
        }
      })
      for (const item of items) item.done = true
      if (acceptedKeys.size > 0) {
        const requeued = await requeueParentFailedChildren(db, acceptedKeys, lookup, deviceId)
        for (const entry of requeued) {
          const snapshot = snapshotOf(entry)
          const built = await buildCandidate(db, snapshot, deviceId, lookup)
          if (built.kind === 'skipped') continue
          if (built.kind === 'failed') {
            if (await markFailedIfUnchanged(db, snapshot, built.reason)) counts.failed += 1
            continue
          }
          const existing = candidates.find((candidate) => candidate.key === built.candidate.key)
          if (existing) {
            existing.snapshot = built.candidate.snapshot
            existing.wire = built.candidate.wire
            existing.references = built.candidate.references
            existing.done = false
          } else {
            candidates.push(built.candidate)
          }
        }
        if (requeued.length > 0) {
          candidates.sort((a, b) => {
            const orderDiff =
              (tableOrder.get(a.snapshot.tableName) ?? SYNC_PUSH_ORDER.length) -
              (tableOrder.get(b.snapshot.tableName) ?? SYNC_PUSH_ORDER.length)
            if (orderDiff !== 0) return orderDiff
            return (a.snapshot.seq ?? 0) - (b.snapshot.seq ?? 0)
          })
        }
      }
    }

    const sendItems = async (items: Candidate[]): Promise<Outcome | null> => {
      const guard = await runtimeGuard()
      if (guard) return guard
      try {
        const response = await transport.push(
          items.map((item) => item.wire),
          { userId: accountId },
        )
        didCommunicate = true
        if (!response || typeof response !== 'object' || !Array.isArray(response.results)) {
          throw new SyncPushTransportError('server', 'invalid_response')
        }
        await processResponse(items, response as { results?: unknown })
        return null
      } catch (rawError) {
        const error = normalizeTransportError(rawError)
        switch (error.kind) {
          case 'too_large': {
            if (items.length === 1) {
              await markBatchFailed(items, error.code ?? 'batch_too_large')
              return null
            }
            const mid = Math.ceil(items.length / 2)
            const left = await sendItems(items.slice(0, mid))
            if (left) return left
            return sendItems(items.slice(mid))
          }
          case 'quota_exceeded':
            // D4/U8: no se toca la cola; el ciclo se detiene y el estado guarda el error.
            return { status: 'retry', errorCode: error.code ?? 'quota_exceeded' }
          case 'unauthorized':
            return { status: 'needs_reauth', errorCode: error.code ?? 'unauthorized' }
          case 'offline':
            return { status: 'offline', errorCode: error.code ?? 'offline' }
          case 'network':
            await retryBatch(items, error.code ?? 'network')
            return { status: 'offline', errorCode: error.code ?? 'network' }
          case 'invalid_batch':
            await markBatchFailed(items, error.code ?? 'invalid_batch')
            return null
          default:
            await retryBatch(items, error.code ?? error.kind)
            return { status: 'retry', errorCode: error.code ?? error.kind }
        }
      }
    }

    let stop: Outcome | null = null
    while (!stop) {
      const pending = candidates.filter((candidate) => !candidate.done)
      if (pending.length === 0) break
      const ready: Candidate[] = []
      let progressed = false
      for (const candidate of pending) {
        const state = await referenceState(db, candidate.references, confirmedKeys)
        if (state === 'blocked') {
          if (await markFailedIfUnchanged(db, candidate.snapshot, 'parent_failed')) {
            counts.failed += 1
          }
          candidate.done = true
          progressed = true
          continue
        }
        if (state === 'ready') ready.push(candidate)
      }
      if (ready.length === 0) {
        if (!progressed) break
        continue
      }
      let index = 0
      while (index < ready.length && !stop) {
        const batch: Candidate[] = []
        let batchBytes = 2
        while (index < ready.length && batch.length < SYNC_PUSH_MAX_ROWS) {
          const candidate = ready[index]
          const current = await readOutboxEntry(db, candidate.snapshot)
          if (!current || !sameOutboxSnapshot(candidate.snapshot, current)) {
            candidate.done = true
            index += 1
            continue
          }
          const rowBytes = serverJsonbByteLength(candidate.wire)
          const addedBytes = rowBytes + (batch.length > 0 ? 2 : 0)
          if (batch.length > 0 && batchBytes + addedBytes > SYNC_PUSH_MAX_BYTES) break
          batch.push(candidate)
          batchBytes += addedBytes
          index += 1
        }
        if (batch.length === 0) continue
        const outcomeFromBatch = await sendItems(batch)
        if (outcomeFromBatch) stop = outcomeFromBatch
      }
    }
    if (stop) outcome = stop
  } finally {
    await releasePushLock(db, ownerId)
  }

  if (outcome.status === 'done') {
    await saveFinalState(db, {
      status: 'idle',
      clearError: true,
      ...(didCommunicate ? { lastSyncAt: new Date(tick()).toISOString() } : {}),
      clockMs: highestMs,
    })
  } else if (
    outcome.status === 'offline' ||
    outcome.status === 'retry' ||
    outcome.status === 'needs_reauth'
  ) {
    await saveFinalState(db, {
      status: outcome.status,
      lastError: outcome.errorCode ?? outcome.status,
      clockMs: highestMs,
    })
  }

  return {
    status: outcome.status,
    ...(outcome.reason ? { reason: outcome.reason } : {}),
    ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
    pushed: counts.pushed,
    failed: counts.failed,
    remaining: await countLiveOutbox(db),
  }
}

export const createPushEngine = (deps: PushEngineDeps): PushEngine => ({
  push: () => runPush(deps),
})

export const pushOutbox = (deps: PushEngineDeps): Promise<SyncPushCycleResult> => runPush(deps)