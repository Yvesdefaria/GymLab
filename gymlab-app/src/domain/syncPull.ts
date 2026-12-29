// F150 U5: reglas puras de la bajada (sync_pull) y de la aplicación de cambios
// remotos: comparación de timestamps de Postgres con microsegundos, conflicto C7
// frente a la outbox viva, validación del cable, orden por dependencia y remapeo
// de snapshots por slug. Sin Dexie ni red.
import { SYNC_PUSH_ORDER, type SyncPushCycleStatus, type SyncPushDeferredReason } from './sync'
import { identityKindOf } from './recordIdentity'

export interface SyncPullRow {
  table_name: string
  record_key: string
  uid?: string | null
  data?: unknown
  deleted?: boolean
  deleted_at?: string | null
  client_updated_at?: string
  server_updated_at?: string | null
  revision?: number | string | null
}

export interface NormalizedSyncPullRow {
  tableName: string
  recordKey: string
  uid?: string
  data: Record<string, unknown>
  deleted: boolean
  deletedAt: string | null
  clientUpdatedAt: string
  serverUpdatedAt: string | null
  revision: number
}

export type SyncPullNormalizeResult =
  | { ok: true; row: NormalizedSyncPullRow }
  | { ok: false; reason: 'invalid_fields' | 'invalid_data' | 'unknown_table' }

const ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/i

// Timestamp de Postgres (timestamptz, microsegundos) a microsegundos desde epoch.
// Devuelve null si no es una fecha ISO válida.
export const parseSyncTimestampMicros = (value: unknown): number | null => {
  if (typeof value !== 'string') return null
  const match = ISO_RE.exec(value.trim())
  if (!match) return null
  const [, y, mo, d, h, mi, s, frac = '', zone = 'Z'] = match
  const year = Number(y)
  const month = Number(mo)
  const day = Number(d)
  const hour = Number(h)
  const minute = Number(mi)
  const second = Number(s)
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 60) {
    return null
  }
  const baseMs = Date.UTC(year, month - 1, day, hour, minute, Math.min(second, 59))
  if (!Number.isFinite(baseMs)) return null
  const date = new Date(baseMs)
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  const micros = Number((frac + '000000').slice(0, 6)) || 0
  let offsetMinutes = 0
  if (zone !== 'Z' && zone !== 'z') {
    const sign = zone.startsWith('-') ? -1 : 1
    const digits = zone.slice(1).replace(':', '')
    const zh = Number(digits.slice(0, 2))
    const zm = digits.length > 2 ? Number(digits.slice(2, 4)) : 0
    if (zh > 23 || zm > 59) {
      return null
    }
    offsetMinutes = sign * (zh * 60 + zm)
  }
  const seconds = baseMs / 1000 + second >= 60 ? baseMs / 1000 + second - 60 : baseMs / 1000
  return Math.round(seconds * 1_000_000) + micros - offsetMinutes * 60 * 1_000_000
}

export const compareSyncTimestamps = (a: string, b: string): number => {
  const left = parseSyncTimestampMicros(a)
  const right = parseSyncTimestampMicros(b)
  if (left === null || right === null) return 0
  return left === right ? 0 : left < right ? -1 : 1
}

export interface SyncPullLocalConflict {
  deleted: boolean
  timestamp: string
}

// C7 tal como lo aplica la bajada (§4.4): sin vivo gana el remoto; con vivo
// numérico gana el mayor; empate gana el borrado y, si no decide el borrado
// (ambos borrados o ambos edits), gana el remoto.
export const decideSyncPullConflict = (
  local: SyncPullLocalConflict | null | undefined,
  remote: { deleted: boolean; timestamp: string },
): 'apply' | 'keep_local' => {
  if (!local) return 'apply'
  const left = parseSyncTimestampMicros(local.timestamp)
  const right = parseSyncTimestampMicros(remote.timestamp)
  if (left === null || right === null) return 'apply'
  if (right > left) return 'apply'
  if (left > right) return 'keep_local'
  if (local.deleted && !remote.deleted) return 'keep_local'
  return 'apply'
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const parseRevision = (value: unknown): number | null => {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null
  }
  if (typeof value === 'string' && /^\d{1,18}$/.test(value)) {
    const n = Number(value)
    return Number.isSafeInteger(n) && n > 0 ? n : null
  }
  return null
}

export const normalizeSyncPullRow = (raw: unknown): SyncPullNormalizeResult => {
  if (!isRecord(raw)) return { ok: false, reason: 'invalid_fields' }
  const tableName = raw.table_name
  if (typeof tableName !== 'string' || tableName === '') {
    return { ok: false, reason: 'invalid_fields' }
  }
  if (identityKindOf(tableName) === undefined) {
    return { ok: false, reason: 'unknown_table' }
  }
  const recordKey = raw.record_key
  if (typeof recordKey !== 'string' || recordKey.length < 1 || recordKey.length > 120) {
    return { ok: false, reason: 'invalid_fields' }
  }
  const revision = parseRevision(raw.revision)
  if (revision === null) return { ok: false, reason: 'invalid_fields' }
  if (typeof raw.deleted !== 'boolean') return { ok: false, reason: 'invalid_fields' }
  const deleted = raw.deleted
  const clientMs = parseSyncTimestampMicros(raw.client_updated_at)
  if (clientMs === null) return { ok: false, reason: 'invalid_fields' }
  let deletedAt: string | null = null
  if (deleted) {
    if (parseSyncTimestampMicros(raw.deleted_at) === null) {
      return { ok: false, reason: 'invalid_fields' }
    }
    deletedAt = raw.deleted_at as string
  } else if (raw.deleted_at !== null && raw.deleted_at !== undefined) {
    return { ok: false, reason: 'invalid_fields' }
  }
  if (raw.uid !== null && raw.uid !== undefined && typeof raw.uid !== 'string') {
    return { ok: false, reason: 'invalid_fields' }
  }
  if (raw.server_updated_at !== null && raw.server_updated_at !== undefined) {
    if (parseSyncTimestampMicros(raw.server_updated_at) === null) {
      return { ok: false, reason: 'invalid_fields' }
    }
  }
  if (!isRecord(raw.data)) return { ok: false, reason: 'invalid_data' }
  return {
    ok: true,
    row: {
      tableName,
      recordKey,
      ...(typeof raw.uid === 'string' && raw.uid !== '' ? { uid: raw.uid } : {}),
      data: raw.data,
      deleted,
      deletedAt,
      clientUpdatedAt: raw.client_updated_at as string,
      serverUpdatedAt:
        typeof raw.server_updated_at === 'string' ? raw.server_updated_at : null,
      revision,
    },
  }
}

const TABLE_ORDER = new Map<string, number>(SYNC_PUSH_ORDER.map((table, index) => [table, index]))
const tableOrder = (table: string): number => TABLE_ORDER.get(table) ?? SYNC_PUSH_ORDER.length

// Orden causal por dependencia (padre antes que hijo) y, dentro de la tabla,
// revisión ascendente; las filas de tablas desconocidas van al final.
export const sortSyncPullRowsForApply = <T extends { tableName: string; revision: number }>(
  rows: readonly T[],
): T[] =>
  rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const order = tableOrder(a.row.tableName) - tableOrder(b.row.tableName)
      if (order !== 0) return order
      if (a.row.revision !== b.row.revision) return a.row.revision - b.row.revision
      return a.index - b.index
    })
    .map(({ row }) => row)

export interface SnapshotRemapResult {
  snapshot: Record<string, unknown>
  missingSlugs: string[]
}

// Remapea las claves (exerciseId) de muscleSnapshot/planSnapshot usando el mapa
// del cable id->slug y el slug->id local. Si el slug no existe, conserva la clave
// y lo reporta para reintento.
export const remapSnapshotExerciseIds = (
  snapshot: Record<string, unknown>,
  slugsByWireId: Record<string, string>,
  localIdBySlug: Record<string, number>,
): SnapshotRemapResult => {
  const out: Record<string, unknown> = {}
  const missing = new Set<string>()
  for (const [key, value] of Object.entries(snapshot)) {
    const slug = slugsByWireId[key]
    const mapped = slug === undefined ? undefined : localIdBySlug[slug]
    if (slug !== undefined && mapped === undefined) missing.add(slug)
    out[mapped === undefined ? key : String(mapped)] = value
  }
  return { snapshot: out, missingSlugs: [...missing] }
}

export type SyncPullTransportErrorKind =
  | 'offline'
  | 'network'
  | 'unauthorized'
  | 'server'
  | 'invalid_response'

export interface SyncPullTransport {
  pull(
    cursors: Record<string, number>,
    options: { userId: string; limit: number },
  ): Promise<SyncPullRow[]>
}

export type SyncPullCycleStatus = SyncPushCycleStatus
export type SyncPullDeferredReason = SyncPushDeferredReason

export interface SyncPullCycleResult {
  status: SyncPullCycleStatus
  reason?: SyncPullDeferredReason
  errorCode?: string
  applied: number
  kept: number
  blocked: number
  pages: number
  pendingRetries: number
}
