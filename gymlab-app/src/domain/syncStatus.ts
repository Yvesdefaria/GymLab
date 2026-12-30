// F150 U6 (S5–S7, diseño §4.7): deriva el estado visible de la línea de «Más» a
// partir de syncState y la outbox (lectura reactiva). Función pura: sin Dexie, sin
// i18n y sin reloj propio; la UI traduce los descriptores.
import type { SyncOutboxRow, SyncStateRow } from './sync'
import { toLocalDateStr } from './dates'

export type SyncStatusKind =
  | 'never'
  | 'synced'
  | 'pending'
  | 'syncing'
  | 'offline'
  | 'error'
  | 'failed'
  | 'workout_deferred'

export interface SyncStatusSnapshot {
  state?: SyncStateRow
  outbox: SyncOutboxRow[]
}

export interface SyncStatusEnv {
  nowMs: number
  online: boolean
  running: boolean
  manualDeferred: boolean
  activeWorkout: boolean
  sessionExpired: boolean
  accountsEnabled: boolean
}

export type SyncRelativeTime =
  | { unit: 'now' }
  | { unit: 'minutes' | 'hours' | 'days'; count: number }

export interface SyncLastSeen {
  day: 'today' | 'yesterday' | 'earlier'
  iso: string
}

export interface SyncStatusView {
  kind: SyncStatusKind
  // Cambios del usuario esperando subir (sin enviados/sobrescritos ni renacimientos).
  pendingCount: number
  // Filas que el motor no pudo subir; nunca se ocultan.
  failedCount: number
  lastSyncAtMs: number | null
  relative: SyncRelativeTime | null
  lastSeen: SyncLastSeen | null
  errorCode: string | null
  quotaExceeded: boolean
}

// La outbox `sent`/`superseded` ya no cuenta; una entrada de renacimiento deducido
// (`revival`) es interna y no es un cambio del usuario.
export const isCountedPendingRow = (row: SyncOutboxRow): boolean =>
  row.status === 'pending' && row.revival !== true

export const isFailedRow = (row: SyncOutboxRow): boolean => row.status === 'failed'

export const countPendingChanges = (outbox: SyncOutboxRow[]): number =>
  outbox.filter(isCountedPendingRow).length

export const countFailedChanges = (outbox: SyncOutboxRow[]): number =>
  outbox.filter(isFailedRow).length

const parseIsoMs = (value: string | undefined | null): number | null => {
  if (typeof value !== 'string' || value === '') return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

export const lastSyncAtMsOf = (state: SyncStateRow | undefined): number | null =>
  parseIsoMs(state?.lastSyncAt)

// Primer nextAttemptAt futuro de la outbox (reintentos del motor): un solo
// temporizador lo usa como despertar.
export const earliestRetryAtMs = (outbox: SyncOutboxRow[]): number | null => {
  let earliest: number | null = null
  for (const row of outbox) {
    if (row.status !== 'pending' && row.status !== 'failed') continue
    const ms = parseIsoMs(row.nextAttemptAt)
    if (ms === null) continue
    if (earliest === null || ms < earliest) earliest = ms
  }
  return earliest
}

export const relativeSyncTime = (
  lastSyncAtMs: number,
  nowMs: number,
): SyncRelativeTime => {
  const diffMs = Math.max(0, nowMs - lastSyncAtMs)
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 1) return { unit: 'now' }
  if (minutes < 60) return { unit: 'minutes', count: minutes }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { unit: 'hours', count: hours }
  return { unit: 'days', count: Math.floor(hours / 24) }
}

// Día local de la última sincronización respecto de hoy (para «hoy, 09:12»).
export const syncLastSeen = (
  lastSyncAtMs: number | null,
  nowMs: number,
): SyncLastSeen | null => {
  if (lastSyncAtMs === null) return null
  const iso = new Date(lastSyncAtMs).toISOString()
  const dayOf = (ms: number): string => toLocalDateStr(new Date(ms))
  const today = dayOf(nowMs)
  const last = dayOf(lastSyncAtMs)
  if (last === today) return { day: 'today', iso }
  const yesterday = toLocalDateStr(new Date(nowMs - 24 * 60 * 60 * 1000))
  if (last === yesterday) return { day: 'yesterday', iso }
  return { day: 'earlier', iso }
}

const ERROR_STATUSES = new Set(['offline', 'retry', 'needs_reauth'])

export const computeSyncStatus = (
  snapshot: SyncStatusSnapshot,
  env: SyncStatusEnv,
): SyncStatusView | null => {
  if (!env.accountsEnabled) return null

  // S2: con un entreno activo el estado nunca aparece; solo el aviso de que un
  // pedido manual se sincronizará al terminar.
  if (env.activeWorkout) {
    if (!env.manualDeferred) return null
    return {
      kind: 'workout_deferred',
      pendingCount: 0,
      failedCount: 0,
      lastSyncAtMs: null,
      relative: null,
      lastSeen: null,
      errorCode: null,
      quotaExceeded: false,
    }
  }

  // S6: la sesión caducada ya tiene su aviso de «Reconectar»; no se duplica.
  if (env.sessionExpired) return null

  const state = snapshot.state
  const outbox = snapshot.outbox
  const pendingCount = countPendingChanges(outbox)
  const failedCount = countFailedChanges(outbox)
  const lastSyncAtMs = lastSyncAtMsOf(state)
  const lastError = typeof state?.lastError === 'string' && state.lastError !== '' ? state.lastError : null
  const errorStatus = typeof state?.status === 'string' && ERROR_STATUSES.has(state.status)
  const errorCode = errorStatus ? lastError : null

  const base = {
    pendingCount,
    failedCount,
    lastSyncAtMs,
    relative: lastSyncAtMs === null ? null : relativeSyncTime(lastSyncAtMs, env.nowMs),
    lastSeen: syncLastSeen(lastSyncAtMs, env.nowMs),
    errorCode,
    quotaExceeded: errorCode === 'quota_exceeded',
  }

  if (env.running) return { ...base, kind: 'syncing' }
  if (failedCount > 0) return { ...base, kind: 'failed' }
  if (!env.online) return { ...base, kind: 'offline' }
  if (errorCode !== null) return { ...base, kind: 'error' }
  if (pendingCount > 0) {
    return { ...base, kind: lastSyncAtMs === null ? 'never' : 'pending' }
  }
  if (lastSyncAtMs !== null) return { ...base, kind: 'synced' }
  return { ...base, kind: 'never' }
}
