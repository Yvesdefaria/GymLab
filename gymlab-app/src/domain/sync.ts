// F150 U3: estado local del motor de sync (outbox, tombstones, cursores, estado),
// reintentos con backoff acotado y reglas puras de captura. Sin Dexie ni red.
import { CUSTOM_ID_BASE } from './catalogRefs'
import { isSyncedMetaKey } from './metaKeys'
import { identityKindOf, supplementSeedKey } from './recordIdentity'

export const SYNC_STATE_TABLES = [
  'syncOutbox',
  'syncTombstones',
  'syncCursors',
  'syncState',
] as const

export type SyncStateTableName = (typeof SYNC_STATE_TABLES)[number]

export const SYNC_CAPTURE_TABLES = [
  'workouts',
  'workoutSets',
  'routines',
  'routineDays',
  'routineItems',
  'bodyWeight',
  'profile',
  'bodyMeasurements',
  'skinfolds',
  'dailySteps',
  'mealEntries',
  'foods',
  'sessionJournals',
  'benchmarkResults',
  'periodizationPlans',
  'workoutTemplates',
  'supplements',
  'achievementClaims',
  'activeProgram',
  'exerciseNotes',
  'meta',
] as const

export type SyncCaptureTableName = (typeof SYNC_CAPTURE_TABLES)[number]

export type SyncOp = 'upsert' | 'delete'
export type SyncOutboxStatus = 'pending' | 'sent' | 'failed' | 'superseded'

export interface SyncOutboxRow {
  seq?: number
  tableName: string
  recordKey: string
  uid?: string
  op: SyncOp
  clientUpdatedAt: string
  deletedAt?: string
  status: SyncOutboxStatus
  attempts: number
  nextAttemptAt?: string
  lastError?: string
  createdAt: string
}

export interface SyncTombstoneRow {
  tableName: string
  recordKey: string
  uid?: string
  deletedAt: string
  data?: Record<string, unknown>
  pushedAt?: string
}

export interface SyncCursorRow {
  tableName: string
  revision: number
}

export interface SyncStateRow {
  key: string
  deviceId?: string
  lastSyncAt?: string
  lastError?: string
  status?: string
  bootstrap?: unknown
}

export interface SyncOutboxUpsertInput {
  tableName: string
  recordKey: string
  uid?: string
  clientUpdatedAt: string
  createdAt?: string
}

export interface SyncOutboxDeleteInput {
  tableName: string
  recordKey: string
  uid?: string
  deletedAt: string
  clientUpdatedAt?: string
  createdAt?: string
}

export interface SyncTombstoneInput {
  tableName: string
  recordKey: string
  uid?: string
  deletedAt: string
  data?: Record<string, unknown>
}

const identityFields = (uid: string | undefined): { uid?: string } =>
  typeof uid === 'string' && uid !== '' ? { uid } : {}

// Una entrada por (tabla, clave): editar/borrar reemplaza el estado pendiente y
// reinicia reintentos; nunca se descarta fila local ni se duplica la entrada.
export const buildUpsertOutboxRow = (
  existing: SyncOutboxRow | undefined,
  input: SyncOutboxUpsertInput,
): SyncOutboxRow => ({
  ...(existing?.seq !== undefined ? { seq: existing.seq } : {}),
  tableName: input.tableName,
  recordKey: input.recordKey,
  ...identityFields(input.uid),
  op: 'upsert',
  clientUpdatedAt: input.clientUpdatedAt,
  status: 'pending',
  attempts: 0,
  createdAt: existing?.createdAt ?? input.createdAt ?? input.clientUpdatedAt,
})

export const buildDeleteOutboxRow = (
  existing: SyncOutboxRow | undefined,
  input: SyncOutboxDeleteInput,
): SyncOutboxRow => ({
  ...(existing?.seq !== undefined ? { seq: existing.seq } : {}),
  tableName: input.tableName,
  recordKey: input.recordKey,
  ...identityFields(input.uid),
  op: 'delete',
  clientUpdatedAt: input.clientUpdatedAt ?? input.deletedAt,
  deletedAt: input.deletedAt,
  status: 'pending',
  attempts: 0,
  createdAt: existing?.createdAt ?? input.createdAt ?? input.deletedAt,
})

export const buildTombstoneRow = (
  _existing: SyncTombstoneRow | undefined,
  input: SyncTombstoneInput,
): SyncTombstoneRow => {
  const data = input.data
  return {
    tableName: input.tableName,
    recordKey: input.recordKey,
    ...identityFields(input.uid),
    deletedAt: input.deletedAt,
    ...(data && Object.keys(data).length > 0 ? { data } : {}),
  }
}

// Filas que no viajan nunca (C2): catálogo sembrado, rutinas/días/ítems del seed,
// plantillas integradas y claves de meta del dispositivo.
export const shouldSyncRow = (table: string, row: Record<string, unknown>): boolean => {
  if (!identityKindOf(table)) return false
  switch (table) {
    case 'meta':
      return typeof row.key === 'string' && isSyncedMetaKey(row.key)
    case 'routines':
      return (
        row.isCustom === true ||
        (typeof row.id === 'number' && row.id >= CUSTOM_ID_BASE)
      )
    case 'routineDays':
      return typeof row.routineId === 'number' && row.routineId >= CUSTOM_ID_BASE
    case 'routineItems':
      return typeof row.routineDayId === 'number' && row.routineDayId >= CUSTOM_ID_BASE
    case 'workoutTemplates':
      return row.isBuiltIn !== true
    default:
      return true
  }
}

// Payload de identidad de un tombstone (contrato del servidor §3.2): {} cuando la
// clave sale del uid; los campos naturales cuando no.
export const tombstoneIdentityData = (
  table: string,
  row: Record<string, unknown>,
): Record<string, unknown> => {
  switch (identityKindOf(table)) {
    case 'local_date':
      return typeof row.localDate === 'string' && row.localDate !== ''
        ? { localDate: row.localDate }
        : {}
    case 'claim_key':
      return typeof row.claimKey === 'string' && row.claimKey !== ''
        ? { claimKey: row.claimKey }
        : {}
    case 'meta_key':
      return typeof row.key === 'string' && row.key !== '' ? { key: row.key } : {}
    case 'exercise_note':
      return typeof row.exerciseId === 'number' || typeof row.exerciseId === 'string'
        ? { exerciseId: row.exerciseId }
        : {}
    case 'supplement':
      return supplementSeedKey(row) !== undefined && typeof row.name === 'string'
        ? { name: row.name }
        : {}
    default:
      return {}
  }
}

// Backoff acotado de §4.3: 30 s · 2^(intento-1), tope 15 min; el jitter nunca
// supera el tope. Tras 8 intentos la entrada pasa a failed (visible, no se borra).
export const SYNC_MAX_ATTEMPTS = 8
export const SYNC_RETRY_BASE_MS = 30_000
export const SYNC_RETRY_MAX_MS = 15 * 60_000

export const syncRetryDelayMs = (attempts: number, jitterMs = 0): number => {
  const n = Number.isFinite(attempts) ? Math.max(1, Math.floor(attempts)) : 1
  const base = Math.min(SYNC_RETRY_MAX_MS, SYNC_RETRY_BASE_MS * 2 ** Math.min(n - 1, 30))
  return Math.min(SYNC_RETRY_MAX_MS, base + Math.max(0, jitterMs))
}

export interface SyncRetryResult {
  status: 'pending' | 'failed'
  attempts: number
  nextAttemptAt?: string
  lastError: string
}

export const syncRetryFailure = (
  entry: { attempts?: number },
  errorCode: string,
  now: Date | string,
  jitterMs = 0,
): SyncRetryResult => {
  const attempts = Math.max(0, Math.floor(entry.attempts ?? 0)) + 1
  if (attempts >= SYNC_MAX_ATTEMPTS) {
    return { status: 'failed', attempts, lastError: errorCode }
  }
  const nowMs = typeof now === 'string' ? Date.parse(now) : now.getTime()
  return {
    status: 'pending',
    attempts,
    nextAttemptAt: new Date(nowMs + syncRetryDelayMs(attempts, jitterMs)).toISOString(),
    lastError: errorCode,
  }
}

// Una entrada `sent`/`superseded` ya no cuenta como cambio local vivo (§4.4).
export const isLiveOutboxStatus = (status: SyncOutboxStatus): boolean =>
  status === 'pending' || status === 'failed'
