// F150 U3: estado local del motor de sync (outbox, tombstones, cursores, estado),
// reintentos con backoff acotado y reglas puras de captura. Sin Dexie ni red.
import { DEVICE_ONLY_FIELDS } from './syncDeviceFields'
export { DEVICE_ONLY_FIELDS, isDeviceOnlyField } from './syncDeviceFields'
import { CUSTOM_ID_BASE } from './catalogRefs'
import { isSyncedMetaKey } from './metaKeys'
import { identityKindOf, supplementSeedKey } from './recordIdentity'
import type { LegacyLinkUploadPlan } from './legacyLink'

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
  // F150 U4: última hora aceptada por el servidor en este registro; evita que un
  // reloj atrasado produzca una edición más vieja que la ya subida (C7).
  lastAckedAt?: string
  // Contador de versión de la entrada (sube en cada coalescido): detecta ediciones
  // en vuelo aunque caigan en el mismo milisegundo.
  version?: number
  // F150 T2b (D1): identidad del envío lógico; los reintentos la conservan y cada
  // edición nueva (coalescido o borrado) estrena una. Opcional en bases existentes:
  // el motor la crea y persiste antes del primer envío (sin subir la versión Dexie).
  sendId?: string
  // F150 T4d (S10): entrada deducida por renacimiento de padre; un stale con la
  // misma hora asienta la entrada sin reiniciar el cursor de la tabla.
  revival?: boolean
  // F150 U7: fila encolada por la primera subida (progreso total/subida).
  bootstrap?: boolean
  // F150 U7: esta entrada ya contó como subida en bootstrapProgress.
  bootstrapCounted?: boolean
}

export interface SyncTombstoneRow {
  tableName: string
  recordKey: string
  uid?: string
  deletedAt: string
  data?: Record<string, unknown>
  pushedAt?: string
  // F150 T4d (S10): contenido local del padre borrado para poder deducir su
  // renacimiento, y vínculos de entrenos desvinculados al borrar rutina/día.
  // Campos locales opcionales (sin subir Dexie, nunca viajan).
  content?: Record<string, unknown>
  localId?: number
  detachedWorkouts?: Array<{ recordKey: string; dayKey?: string }>
  detachedWorkout?: { routineKey?: string; dayKey?: string }
  // F150 T4f (S11): identidades del padre resueltas al ocultar la fila (nunca se
  // vuelve a buscar por número interno). `parentTable/parentRecordKey` para hijos de
  // cascada; en workouts, sus vínculos a rutina/día vigentes al borrarse.
  parentTable?: string
  parentRecordKey?: string
  routineKey?: string
  dayKey?: string
}

export interface SyncCursorRow {
  tableName: string
  revision: number
}

export interface SyncPullRetryState {
  tableName: string
  recordKey: string
  uid?: string
  data?: Record<string, unknown>
  deleted: boolean
  deletedAt?: string | null
  clientUpdatedAt?: string
  serverUpdatedAt?: string | null
  revision: number
  reason: string
  kind: 'blocked' | 'remap'
  firstSeenAt: string
  updatedAt: string
}

export interface SyncStateRow {
  key: string
  deviceId?: string
  lastSyncAt?: string
  lastError?: string
  status?: string
  bootstrap?: unknown
  // High-water del reloj del dispositivo para backoff y lease del lock.
  clockMs?: number
  // Fila separada `key: 'lock'` del lock de runner único entre pestañas.
  lockOwner?: string
  lockExpiresAt?: string
  // Pestaña que tomó el lock: una recarga de la misma pestaña puede retomarlo
  // sin esperar el lease de 60 s, pero otra pestaña sigue frenada.
  lockTabId?: string
  // F150 U5: cursor de lectura ya procesado por tabla (incluye filas bloqueadas
  // en reintento) para no quedar trabado repitiendo la misma página.
  pullTraversal?: Record<string, number>
  // Fila separada `pullRetry:<tabla>:<clave>`: fila remota pendiente de reintento.
  pullRetry?: SyncPullRetryState
  // F150 U5: tablas cuyo cursor hay que reiniciar porque un push salió stale
  // contra una fila que ya estaba por debajo del cursor local.
  pullResetTables?: string[]
  // F150 T4b (S9 D3): origen remoto de una fila para logros/avisos; la clave
  // `origin:<tabla>:<clave>` guarda el updatedAt que tenía la fila al aplicarse.
  remoteUpdatedAt?: string
  // F150 T4b/T4d: hijo vivo llegado con el padre borrado o ausente; se guarda
  // aparte (clave `pendingChild:<tabla>:<clave>`) hasta que el padre vuelva.
  pendingChild?: SyncPullRetryState
  // F150 T4d (S10): hijo vivo que esta app borró en cascada al borrar a su padre
  // (clave `parkedLocal:<tabla>:<clave>`). Se guarda con su contenido y su hora.
  parkedLocal?: SyncParkedLocal
  detachedWorkouts?: Array<{ recordKey: string; dayKey?: string }>
  detachedWorkout?: { routineKey?: string; dayKey?: string }
  // F150 U7: progreso de la primera subida (total de filas encoladas / aceptadas).
  bootstrapProgress?: {
    total: number
    uploaded: number
    enqueuedAt?: string
    doneAt?: string
    source?: 'save' | 'merge'
  }
  // F150 U7 (S11): la evaluación de logros y la creación de bases espera a que
  // termine la primera descarga completa de una base de cuenta que aún no sincronizó.
  initialPullHold?: {
    pending: boolean
    startedAt: string
    settledAt?: string
    reason?: string
  }
  // F150 U7 T3a (S13): fin de la primera descarga/vínculo; la evaluación guarda
  // en silencio lo que corresponda a actividad anterior a esta hora.
  achievementSilentBefore?: string
  // F150 U7: valores de localStorage movidos a la base de la cuenta al vincular.
  clientStorageValue?: string
  // F150 U7: identidades que escribió la unión y hay que subir en la primera subida.
  legacyLinkUploadPlan?: LegacyLinkUploadPlan
}

export const parkedLocalKey = (tableName: string, recordKey: string): string =>
  `parkedLocal:${encodeURIComponent(tableName)}:${encodeURIComponent(recordKey)}`

export const detachedWorkoutKey = (recordKey: string): string =>
  `detachedWorkout:${encodeURIComponent(recordKey)}`

export interface SyncParkedLocal {
  tableName: string
  recordKey: string
  uid?: string
  updatedAt: string
  row: Record<string, unknown>
  parentTable?: string
  parentRecordKey?: string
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

// F150 T2b (D1): UUID aleatorio por envío lógico; sin crypto.randomUUID cae a un
// identificador de suficiente entropía para el outbox local.
export const newSyncSendId = (): string => {
  const cryptoObj = globalThis.crypto as { randomUUID?: () => string } | undefined
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID()
  return 'send-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 14)
}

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
  ...(existing?.lastAckedAt ? { lastAckedAt: existing.lastAckedAt } : {}),
  ...(existing?.bootstrap ? { bootstrap: true } : {}),
  ...(existing?.bootstrapCounted ? { bootstrapCounted: true } : {}),
  version: (existing?.version ?? 0) + 1,
  sendId: newSyncSendId(),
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
  ...(existing?.lastAckedAt ? { lastAckedAt: existing.lastAckedAt } : {}),
  ...(existing?.bootstrap ? { bootstrap: true } : {}),
  ...(existing?.bootstrapCounted ? { bootstrapCounted: true } : {}),
  version: (existing?.version ?? 0) + 1,
  sendId: newSyncSendId(),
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
      // Un ítem propio dentro de un día del catálogo (F98.3) es dato del usuario:
      // viaja con la referencia slug + dayIndex sin crear la rutina en el otro teléfono.
      return (
        (typeof row.id === 'number' && row.id >= CUSTOM_ID_BASE) ||
        (typeof row.routineDayId === 'number' && row.routineDayId >= CUSTOM_ID_BASE)
      )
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

// F150 U4: contrato del cable de subida, orden causal y reglas puras de referencias.
// El servidor valida tabla/clave/tamano; aca se arma un payload portable y nunca roto.

export const SYNC_PUSH_ORDER = [
  'routines',
  'routineDays',
  'routineItems',
  'foods',
  'workouts',
  'workoutSets',
  'sessionJournals',
  'mealEntries',
  'bodyWeight',
  'bodyMeasurements',
  'skinfolds',
  'dailySteps',
  'benchmarkResults',
  'supplements',
  'workoutTemplates',
  'periodizationPlans',
  'achievementClaims',
  'profile',
  'activeProgram',
  'exerciseNotes',
  'meta',
] as const

export type SyncPushTableName = (typeof SYNC_PUSH_ORDER)[number]

export const SYNC_PUSH_MAX_ROWS = 500
// Margen bajo el limite de 1 MiB del RPC (que mide el texto jsonb, no el JSON crudo).
export const SYNC_PUSH_MAX_BYTES = 1_000_000

// F150 T2b: medidas del servidor (Postgres §3.3): jsonb se serializa como texto con
// espacios tras ':' y ','; el cliente usa la misma medida antes de enviar.
export const SYNC_SERVER_MAX_DATA_BYTES = 65_536
export const SYNC_SERVER_MAX_BATCH_BYTES = 1_048_576

const textEncoder = new TextEncoder()

// Postgres jsonb guarda los números como numeric y los imprime en notación decimal
// expandida (1e+21 -> 1000000000000000000000). El cliente mide con esa misma forma
// para no subestimar filas con números con exponente.
const expandExponentNumber = (text: string): string => {
  if (!/[eE]/.test(text)) return text
  const [mantissa, exponentText] = text.toLowerCase().split('e')
  const exponent = Number.parseInt(exponentText ?? '0', 10)
  if (!Number.isFinite(exponent)) return text
  let sign = ''
  let digitsPart = mantissa
  if (digitsPart.startsWith('-')) {
    sign = '-'
    digitsPart = digitsPart.slice(1)
  } else if (digitsPart.startsWith('+')) {
    digitsPart = digitsPart.slice(1)
  }
  const [integerPart, fractionPart = ''] = digitsPart.split('.')
  const digits = integerPart + fractionPart
  const point = integerPart.length + exponent
  if (point >= digits.length) return sign + digits + '0'.repeat(point - digits.length)
  if (point > 0) return sign + digits.slice(0, point) + '.' + digits.slice(point)
  return sign + '0.' + '0'.repeat(-point) + digits
}

const serverJsonbNumber = (value: number): string => {
  if (!Number.isFinite(value)) return 'null'
  const text = JSON.stringify(value)
  return text === undefined ? 'null' : expandExponentNumber(text)
}

export const serverJsonbText = (value: unknown): string => {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number') return serverJsonbNumber(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (Array.isArray(value)) return '[' + value.map((item) => serverJsonbText(item)).join(', ') + ']'
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const parts: string[] = []
    for (const key of Object.keys(record)) {
      if (record[key] === undefined) continue
      parts.push(JSON.stringify(key) + ': ' + serverJsonbText(record[key]))
    }
    return '{' + parts.join(', ') + '}'
  }
  return 'null'
}

export const serverJsonbByteLength = (value: unknown): number =>
  textEncoder.encode(serverJsonbText(value)).length

export interface SyncPushRow {
  table: string
  record_key?: string
  uid?: string
  data: Record<string, unknown>
  deleted: boolean
  client_updated_at: string
  deleted_at?: string
  device?: string
  send_id: string
}

export type SyncPushRowStatus = 'applied' | 'stale' | 'rejected'

export interface SyncPushResultRow {
  index: number
  status: SyncPushRowStatus
  reason?: string
}

export interface SyncPushResponse {
  results: SyncPushResultRow[]
}

export type SyncPushTransportErrorKind =
  | 'offline'
  | 'network'
  | 'unauthorized'
  | 'too_large'
  | 'quota_exceeded'
  | 'server'
  | 'invalid_batch'

export class SyncPushTransportError extends Error {
  readonly kind: SyncPushTransportErrorKind
  readonly code?: string

  constructor(kind: SyncPushTransportErrorKind, code?: string) {
    super(code ?? kind)
    this.name = 'SyncPushTransportError'
    this.kind = kind
    this.code = code
  }
}

export interface SyncPushTransport {
  push(rows: SyncPushRow[], options: { userId: string }): Promise<SyncPushResponse>
}

export type SyncPushCycleStatus =
  | 'done'
  | 'offline'
  | 'retry'
  | 'needs_reauth'
  | 'deferred'
  | 'in_progress'

export type SyncPushDeferredReason =
  | 'accounts_disabled'
  | 'not_account_db'
  | 'active_workout'
  | 'read_only'
  | 'reset_in_progress'
  | 'restore_in_progress'
  | 'legacy_link'
  | 'session_missing'
  | 'session_mismatch'
  | 'session_unavailable'
  | 'session_expired'
  | 'lock_lost'

export interface SyncPushCycleResult {
  status: SyncPushCycleStatus
  reason?: SyncPushDeferredReason
  errorCode?: string
  pushed: number
  failed: number
  remaining: number
}

export interface SyncWireReference {
  tableName: string
  recordKey: string
}

export interface SyncWireLookup {
  exercise(exerciseId: number): { slug?: string } | undefined
  workout(workoutId: number): { uid?: string } | undefined
  routine(routineId: number): { id?: number; uid?: string; slug?: string; isCustom?: boolean } | undefined
  routineDay(dayId: number): { id?: number; uid?: string; dayIndex?: number; routineId?: number } | undefined
  routineDayByKey?(uid: string): { id?: number; uid?: string; dayIndex?: number; routineId?: number } | undefined
  food(foodId: number): { uid?: string } | undefined
  // S11: los alimentos propios se resuelven por su identidad foodKey, no por el
  // número local que puede haberse reutilizado.
  foodByKey?(foodKey: string): { uid?: string } | undefined
}

export type SyncWireBuildResult =
  | { ok: true; data: Record<string, unknown>; references: SyncWireReference[] }
  | { ok: false; reason: 'unresolved_reference' | 'non_syncable' }

const DROP = Symbol('drop')

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== 'object') return false
  const proto = Object.getPrototypeOf(value) as unknown
  return proto === Object.prototype || proto === null
}

const isBinary = (value: unknown): boolean => {
  if (typeof Blob !== 'undefined' && value instanceof Blob) return true
  if (value instanceof ArrayBuffer) return true
  return ArrayBuffer.isView(value)
}

const sanitizeSyncValue = (
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): unknown | typeof DROP => {
  if (value === null) return null
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value
    case 'number':
      return Number.isFinite(value) ? value : DROP
    case 'bigint':
    case 'function':
    case 'symbol':
    case 'undefined':
      return DROP
    default:
      break
  }
  if (value instanceof Date) {
    const ms = value.getTime()
    return Number.isNaN(ms) ? DROP : value.toISOString()
  }
  if (isBinary(value)) return DROP
  if (seen.has(value as object)) return DROP
  seen.add(value as object)
  if (Array.isArray(value)) {
    return value.map((item) => {
      const sanitized = sanitizeSyncValue(item, seen)
      return sanitized === DROP ? null : sanitized
    })
  }
  if (!isPlainObject(value)) return DROP
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(value)) {
    const sanitized = sanitizeSyncValue(value[key], seen)
    if (sanitized === DROP) continue
    out[key] = sanitized
  }
  return out
}

const asRecord = (value: unknown): Record<string, unknown> =>
  isPlainObject(value) ? value : {}

const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

// Copia saneada de una fila: sin id local ni campos de dispositivo/cache (§2.3) ni
// valores binarios. Los campos derivados de referencia se agregan despues.
export const stripNonSyncableFields = (
  table: string,
  row: Record<string, unknown>,
): Record<string, unknown> => {
  const sanitized = sanitizeSyncValue(row)
  const copy = { ...asRecord(sanitized) }
  delete copy.id
  for (const field of DEVICE_ONLY_FIELDS[table] ?? []) delete copy[field]
  delete copy.exerciseSlug
  delete copy.snapshotExerciseSlugs
  delete copy.routineUid
  delete copy.routineDayUid
  delete copy.workoutUid
  return copy
}

const addExerciseSlug = (
  copy: Record<string, unknown>,
  row: Record<string, unknown>,
  table: string,
  lookup: SyncWireLookup,
): void => {
  if (table !== 'workoutSets' && table !== 'routineItems' && table !== 'exerciseNotes') return
  const exerciseId = num(row.exerciseId)
  if (exerciseId === undefined) return
  const slug = str(lookup.exercise(exerciseId)?.slug)
  if (slug) copy.exerciseSlug = slug
}

const unresolved: SyncWireBuildResult = { ok: false, reason: 'unresolved_reference' }

// Referencias portables (§2.4): rutinas propias por uid, catalogo por slug + dayIndex,
// ejercicios por slug derivado y alimentos propios por foodKey (se quita el id local).
export interface SyncWireHiddenParent {
  parentTable?: string
  parentRecordKey?: string
}

export const buildSyncWireData = (
  table: string,
  row: Record<string, unknown>,
  lookup: SyncWireLookup,
  hiddenParent?: SyncWireHiddenParent,
): SyncWireBuildResult => {
  const copy = stripNonSyncableFields(table, row)
  const references: SyncWireReference[] = []
  const raw = asRecord(row)

  switch (table) {
    case 'workouts': {
      const snapshotSlugs: Record<string, string> = {}
      for (const snapshotKey of ['muscleSnapshot', 'planSnapshot'] as const) {
        const snapshot = raw[snapshotKey]
        if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) continue
        for (const exerciseKey of Object.keys(snapshot as Record<string, unknown>)) {
          const exerciseId = Number(exerciseKey)
          if (!Number.isInteger(exerciseId)) continue
          const slug = str(lookup.exercise(exerciseId)?.slug)
          if (slug) snapshotSlugs[exerciseKey] = slug
        }
      }
      if (Object.keys(snapshotSlugs).length > 0) copy.snapshotExerciseSlugs = snapshotSlugs
      const detachedRoutineUid = str(raw.routineLinkUid)
      const detachedDayUid = str(raw.routineDayLinkUid)
      delete copy.routineLinkUid
      delete copy.routineDayLinkUid
      const routineId = num(raw.routineId)
      if (routineId === undefined) {
        if (detachedRoutineUid) copy.routineUid = detachedRoutineUid
        if (detachedDayUid) copy.routineDayUid = detachedDayUid
        break
      }
      const routine = lookup.routine(routineId)
      const custom = routineId >= CUSTOM_ID_BASE || routine?.isCustom === true
      if (custom) {
        if (!routine?.uid) {
          // La rutina propia ya no existe: el vínculo deduce y se conserva aparte
          // para que vuelva con la rutina sin cambiar la hora del entreno.
          if (detachedRoutineUid) copy.routineUid = detachedRoutineUid
          if (detachedDayUid) copy.routineDayUid = detachedDayUid
          copy.routineId = null
          copy.routineDayId = null
          delete copy.routineSlug
          delete copy.dayIndex
          break
        }
        delete copy.routineId
        delete copy.routineDayId
        delete copy.routineSlug
        delete copy.dayIndex
        copy.routineUid = routine.uid
        references.push({ tableName: 'routines', recordKey: routine.uid })
        const dayId = num(raw.routineDayId)
        let resolvedDayUid: string | undefined
        if (detachedDayUid) {
          // S11: con la rutina viva, un vínculo de día guardado solo se sube si ese
          // mismo día (por uid) sigue vivo; si murió o su número se reutilizó, se
          // sube sin día y nunca apuntando a otro.
          const liveByKey = lookup.routineDayByKey?.(detachedDayUid)
          if (liveByKey?.uid) resolvedDayUid = liveByKey.uid
        } else if (dayId !== undefined) {
          const day = lookup.routineDay(dayId)
          if (day?.uid && (day.routineId === undefined || day.routineId === routineId)) {
            resolvedDayUid = day.uid
          }
        }
        if (resolvedDayUid) {
          copy.routineDayUid = resolvedDayUid
          references.push({ tableName: 'routineDays', recordKey: resolvedDayUid })
        } else {
          delete copy.routineDayUid
          delete copy.dayIndex
        }
      } else {
        const slug = str(raw.routineSlug) ?? str(routine?.slug)
        let dayIndex = num(raw.dayIndex)
        if (dayIndex === undefined) {
          const dayId = num(raw.routineDayId)
          if (dayId !== undefined) dayIndex = num(lookup.routineDay(dayId)?.dayIndex)
        }
        if (slug) copy.routineSlug = slug
        else delete copy.routineSlug
        if (dayIndex !== undefined) copy.dayIndex = dayIndex
        else delete copy.dayIndex
      }
      delete copy.routineLinkUid
      delete copy.routineDayLinkUid
      break
    }
    case 'activeProgram': {
      if (hiddenParent?.parentTable === 'routines' && hiddenParent.parentRecordKey) {
        delete copy.routineId
        delete copy.routineSlug
        copy.routineUid = hiddenParent.parentRecordKey
        references.push({ tableName: 'routines', recordKey: hiddenParent.parentRecordKey })
        break
      }
      const routineId = num(raw.routineId)
      if (routineId === undefined) return unresolved
      const routine = lookup.routine(routineId)
      const custom = routineId >= CUSTOM_ID_BASE || routine?.isCustom === true
      if (custom) {
        if (!routine?.uid) return unresolved
        delete copy.routineId
        delete copy.routineSlug
        copy.routineUid = routine.uid
        references.push({ tableName: 'routines', recordKey: routine.uid })
      } else {
        const slug = str(raw.routineSlug) ?? str(routine?.slug)
        if (!slug) return unresolved
        copy.routineSlug = slug
      }
      break
    }
    case 'routineDays': {
      if (hiddenParent?.parentTable === 'routines' && hiddenParent.parentRecordKey) {
        delete copy.routineId
        copy.routineUid = hiddenParent.parentRecordKey
        references.push({ tableName: 'routines', recordKey: hiddenParent.parentRecordKey })
        break
      }
      const routineId = num(raw.routineId)
      if (routineId === undefined) return unresolved
      const routine = lookup.routine(routineId)
      if (!routine) return unresolved
      const own = routineId >= CUSTOM_ID_BASE || routine.isCustom === true
      if (!own) return { ok: false, reason: 'non_syncable' }
      if (!routine.uid) return unresolved
      delete copy.routineId
      copy.routineUid = routine.uid
      references.push({ tableName: 'routines', recordKey: routine.uid })
      break
    }
    case 'routineItems': {
      if (hiddenParent?.parentTable === 'routineDays' && hiddenParent.parentRecordKey) {
        addExerciseSlug(copy, raw, table, lookup)
        delete copy.routineDayId
        delete copy.routineSlug
        delete copy.dayIndex
        copy.routineDayUid = hiddenParent.parentRecordKey
        references.push({ tableName: 'routineDays', recordKey: hiddenParent.parentRecordKey })
        break
      }
      const dayId = num(raw.routineDayId)
      if (dayId === undefined) return unresolved
      const day = lookup.routineDay(dayId)
      if (!day) return unresolved
      addExerciseSlug(copy, raw, table, lookup)
      if (dayId < CUSTOM_ID_BASE) {
        const routineId = num(day.routineId)
        const routine = routineId === undefined ? undefined : lookup.routine(routineId)
        const slug = str(routine?.slug)
        const dayIndex = num(day.dayIndex)
        if (!slug || dayIndex === undefined || routine?.isCustom === true) return unresolved
        delete copy.routineDayId
        copy.routineSlug = slug
        copy.dayIndex = dayIndex
      } else {
        if (!day.uid) return unresolved
        delete copy.routineDayId
        copy.routineDayUid = day.uid
        references.push({ tableName: 'routineDays', recordKey: day.uid })
      }
      break
    }
    case 'workoutSets':
    case 'sessionJournals': {
      if (hiddenParent?.parentTable === 'workouts' && hiddenParent.parentRecordKey) {
        delete copy.workoutId
        copy.workoutUid = hiddenParent.parentRecordKey
        references.push({ tableName: 'workouts', recordKey: hiddenParent.parentRecordKey })
        if (table === 'workoutSets') addExerciseSlug(copy, raw, table, lookup)
        break
      }
      const workoutId = num(raw.workoutId)
      if (workoutId === undefined) return unresolved
      const workout = lookup.workout(workoutId)
      if (!workout?.uid) return unresolved
      delete copy.workoutId
      copy.workoutUid = workout.uid
      references.push({ tableName: 'workouts', recordKey: workout.uid })
      if (table === 'workoutSets') addExerciseSlug(copy, raw, table, lookup)
      break
    }
    case 'exerciseNotes':
      addExerciseSlug(copy, raw, table, lookup)
      break
    case 'mealEntries': {
      const items = Array.isArray(copy.items) ? copy.items : []
      copy.items = items.map((entry) => {
        const item = { ...asRecord(entry) }
        const foodKey = str(item.foodKey)
        if (foodKey && lookup.foodByKey) {
          const food = lookup.foodByKey(foodKey)
          delete item.foodId
          if (food?.uid) {
            references.push({ tableName: 'foods', recordKey: food.uid })
          }
          return item
        }
        const foodId = num(item.foodId)
        if (foodId !== undefined) {
          const food = lookup.food(foodId)
          if (food?.uid) {
            delete item.foodId
            references.push({ tableName: 'foods', recordKey: food.uid })
          }
        }
        return item
      })
      break
    }
    default:
      break
  }

  return { ok: true, data: copy, references }
}

// Datos de identidad de un tombstone (§3.2): {} si la clave sale del uid; si no, los
// campos naturales que exige sync_record_key.
export const buildSyncTombstoneData = (
  table: string,
  recordKey: string,
  data?: Record<string, unknown>,
): Record<string, unknown> => {
  const clean = asRecord(sanitizeSyncValue(data ?? {}))
  switch (identityKindOf(table)) {
    case 'local_date':
      return { localDate: str(clean.localDate) ?? recordKey }
    case 'claim_key':
      return { claimKey: str(clean.claimKey) ?? recordKey }
    case 'meta_key':
      return { key: str(clean.key) ?? recordKey }
    case 'exercise_note': {
      const raw = clean.exerciseId
      const id =
        typeof raw === 'number'
          ? raw
          : typeof raw === 'string' && /^\d{1,9}$/.test(raw)
            ? Number(raw)
            : /^ex:\d{1,9}$/.test(recordKey)
              ? Number(recordKey.slice(3))
              : undefined
      return id === undefined ? {} : { exerciseId: id }
    }
    case 'supplement': {
      const name = str(clean.name)
      return name ? { name } : {}
    }
    default:
      return {}
  }
}

export interface SyncWireTimestamps {
  clientUpdatedAt: string
  deletedAt?: string
}

const parseIsoMs = (value: unknown): number | null => {
  if (typeof value !== 'string' || value === '') return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

// F150 T4h (S10): piso de hora para una edición/borrado local. Tras aplicar una fila
// remota su updatedAt es la hora efectiva del servidor; si el reloj del teléfono está
// atrás, la acción nueva del usuario tiene que quedar 1 ms por encima de esa hora
// para ganar en el servidor. Con el reloj adelantado o igual, no cambia nada.
export const nextSyncTimestamp = (nowIso: string, floor: unknown): string => {
  const nowMs = parseIsoMs(nowIso)
  const floorMs = parseIsoMs(floor)
  if (nowMs === null) return nowIso
  if (floorMs === null || nowMs > floorMs) return nowIso
  return new Date(floorMs + 1).toISOString()
}

// Horas del sobre: la de la outbox tal cual, salvo que el reloj haya retrocedido
// respecto de la ultima hora aceptada (entonces avanza 1 ms para no perder la edicion).
export const resolveSyncWireTimestamps = (
  entry: Pick<SyncOutboxRow, 'op' | 'clientUpdatedAt' | 'deletedAt' | 'lastAckedAt'>,
): SyncWireTimestamps | null => {
  const base = parseIsoMs(entry.clientUpdatedAt)
  if (base === null) return null
  const acked = parseIsoMs(entry.lastAckedAt)
  if (entry.op === 'delete') {
    const deletedBase = entry.deletedAt === undefined ? base : parseIsoMs(entry.deletedAt)
    if (deletedBase === null) return null
    const effective = Math.max(base, deletedBase)
    if (acked !== null && effective <= acked) {
      const iso = new Date(acked + 1).toISOString()
      return { clientUpdatedAt: iso, deletedAt: iso }
    }
    return {
      clientUpdatedAt: entry.clientUpdatedAt,
      deletedAt: entry.deletedAt ?? entry.clientUpdatedAt,
    }
  }
  if (acked !== null && base <= acked) {
    return { clientUpdatedAt: new Date(acked + 1).toISOString() }
  }
  return { clientUpdatedAt: entry.clientUpdatedAt }
}

export const isPushOutboxEligible = (
  entry: Pick<SyncOutboxRow, 'status' | 'nextAttemptAt'>,
  nowIso: string,
): boolean => {
  if (entry.status !== 'pending' && entry.status !== 'failed') return false
  if (entry.nextAttemptAt === undefined) return entry.status === 'pending'
  const next = parseIsoMs(entry.nextAttemptAt)
  const now = parseIsoMs(nowIso)
  if (next === null || now === null) return false
  return next <= now
}

const isTruthyBootstrapMarker = (value: unknown): boolean => {
  if (value === true) return true
  if (value === false || value === null || value === undefined) return false
  if (typeof value === 'number') return value > 0
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    return normalized !== '' && normalized !== 'false' && normalized !== '0' && normalized !== 'pending'
  }
  if (Array.isArray(value)) return value.length > 0 && value.every(isTruthyBootstrapMarker)
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    if ('done' in record && record.done === false) return false
    const values = Object.values(record)
    return values.length > 0 && values.every(isTruthyBootstrapMarker)
  }
  return false
}

// La primera subida (U7) marca syncState.bootstrap cuando encolo todo. Sin esa
// marca, una cola vacia no prueba que la nube tenga los datos completos.
export const isSyncBootstrapped = (
  state: Partial<SyncStateRow> | undefined,
): boolean => {
  if (!state) return false
  return isTruthyBootstrapMarker(state.bootstrap)
}
