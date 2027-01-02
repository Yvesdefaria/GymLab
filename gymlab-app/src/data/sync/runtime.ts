// F150 U4/U5: runtime compartido por los motores de subida y bajada: guards
// (interruptor, base de cuenta, reset/restauración/solo lectura, entreno activo,
// sesión válida), lock de runner único entre pestañas y estado singleton.
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { AuthSession } from '@/domain/auth'
import { isAccountDbName, isValidAccountId } from '@/domain/accountDb'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { isActiveWorkoutInProgress } from '@/contracts/activeWorkout'
import {
  isLiveOutboxStatus,
  type SyncOutboxRow,
  type SyncPushDeferredReason,
  type SyncStateRow,
} from '@/domain/sync'
import { isUserDataReadOnly } from '@/data/readOnlyGuard'
import { readResetInProgress } from '@/data/maintenance/resetStorage'
import { isRestoreInProgress } from '@/data/repositories/dexie/syncMarks'
import { currentSessionValidity } from '@/data/sessionRevalidation'
import { readLegacyLinkJournal } from '@/data/legacyLink/journal'
import { STORAGE_KEYS } from '@/contracts/storage'
import { isBeforePointOfNoReturn } from '@/domain/legacyLink'

export interface SyncEngineBaseDeps {
  db: GymLabDB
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
  lockLeaseMs?: number
  ownerId?: string
  // F150 U7 T4b (S14): la descarga propia del motor de vínculo puede correr en la
  // base de la cuenta aunque el diario esté antes del punto sin retorno; el
  // programador normal no.
  legacyLinkOwnDownload?: boolean
  // Identificador de pestaña (persiste en sessionStorage durante la recarga).
  tabId?: string
}

export const ACCOUNT_DB_PREFIX = 'GymLabDB__'
export const DEFAULT_LOCK_LEASE_MS = 60_000
export const STATE_ROW = 'state'
export const LOCK_ROW = 'lock'

export const accountIdFromDbName = (name: string): string | null => {
  if (!isAccountDbName(name)) return null
  const id = name.slice(ACCOUNT_DB_PREFIX.length)
  return isValidAccountId(id) ? id.toLowerCase() : null
}

export const newDeviceId = (): string => {
  const cryptoObj = globalThis.crypto as { randomUUID?: () => string } | undefined
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID().slice(0, 64)
  return ('dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)).slice(0, 64)
}

export const newOwnerId = (): string =>
  'owner-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)

const TAB_STORAGE_KEY = STORAGE_KEYS.syncTabId
let fallbackTabId: string | null = null

export const currentSyncTabId = (): string => {
  try {
    const storage = globalThis.sessionStorage
    const existing = storage?.getItem(TAB_STORAGE_KEY)
    if (existing) return existing
    const id = newOwnerId()
    storage?.setItem(TAB_STORAGE_KEY, id)
    return id
  } catch {
    fallbackTabId ??= newOwnerId()
    return fallbackTabId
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

export const stateTable = (db: GymLabDB) => db.table('syncState')

export const checkStaticGuards = (
  deps: SyncEngineBaseDeps,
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
  const active = deps.isActiveWorkout ?? isActiveWorkoutInProgress
  if (active()) return 'active_workout'
  return null
}

export const checkSessionGuard = async (
  deps: SyncEngineBaseDeps,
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

const acquireSyncLock = async (
  db: GymLabDB,
  ownerId: string,
  leaseMs: number,
  rawNowMs: number,
  tabId: string,
): Promise<{ acquired: boolean; nowMs: number; deviceId: string }> =>
  db.transaction('rw', stateTable(db), async () => {
    const state = (await stateTable(db).get(STATE_ROW)) as SyncStateRow | undefined
    const priorClock =
      typeof state?.clockMs === 'number' && Number.isFinite(state.clockMs) ? state.clockMs : 0
    const effective = Math.max(rawNowMs, priorClock)
    const deviceId = state?.deviceId ?? newDeviceId()
    const currentState: SyncStateRow = {
      ...(state ?? { key: STATE_ROW }),
      key: STATE_ROW,
      deviceId,
      clockMs: effective,
    }
    const lock = (await stateTable(db).get(LOCK_ROW)) as SyncStateRow | undefined
    const expiresMs = lock?.lockExpiresAt ? Date.parse(lock.lockExpiresAt) : Number.NaN
    if (
      lock?.lockOwner &&
      lock.lockOwner !== ownerId &&
      lock.lockTabId !== tabId &&
      Number.isFinite(expiresMs) &&
      expiresMs > effective
    ) {
      return { acquired: false, nowMs: effective, deviceId }
    }
    await stateTable(db).put(currentState)
    await stateTable(db).put({
      key: LOCK_ROW,
      lockOwner: ownerId,
      lockTabId: tabId,
      lockExpiresAt: new Date(effective + leaseMs).toISOString(),
    } as SyncStateRow)
    return { acquired: true, nowMs: effective, deviceId }
  })

const renewSyncLock = async (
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
    await stateTable(db).put({
      ...(state ?? { key: STATE_ROW }),
      key: STATE_ROW,
      clockMs: effective,
    } as SyncStateRow)
    return effective
  })

const releaseSyncLock = async (db: GymLabDB, ownerId: string): Promise<void> => {
  try {
    await db.transaction('rw', stateTable(db), async () => {
      const lock = (await stateTable(db).get(LOCK_ROW)) as SyncStateRow | undefined
      if (lock?.lockOwner === ownerId) await stateTable(db).delete(LOCK_ROW)
    })
  } catch {
    // La base puede haberse cerrado a mitad del cierre de la pestaña; el lease vence igual.
  }
}

export interface SaveSyncStatePatch {
  status?: string
  lastError?: string
  clearError?: boolean
  lastSyncAt?: string
}

const saveSyncState = async (
  db: GymLabDB,
  patch: SaveSyncStatePatch,
  clockMs: number,
): Promise<void> => {
  try {
    await db.transaction('rw', stateTable(db), async () => {
      const current = (await stateTable(db).get(STATE_ROW)) as SyncStateRow | undefined
      const next: SyncStateRow = {
        ...(current ?? { key: STATE_ROW, deviceId: newDeviceId() }),
        key: STATE_ROW,
        clockMs: Math.max(
          clockMs,
          typeof current?.clockMs === 'number' && Number.isFinite(current.clockMs)
            ? current.clockMs
            : 0,
        ),
      }
      if (patch.status !== undefined) next.status = patch.status
      if (patch.lastError !== undefined) next.lastError = patch.lastError
      else if (patch.clearError) delete next.lastError
      if (patch.lastSyncAt !== undefined) next.lastSyncAt = patch.lastSyncAt
      await stateTable(db).put(next)
    })
  } catch {
    // Estado best-effort: no cambia el resultado de la operación ya confirmada.
  }
}

export const countLiveOutbox = async (db: GymLabDB): Promise<number> => {
  try {
    const rows = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
    return rows.filter((row) => isLiveOutboxStatus(row.status)).length
  } catch {
    return 0
  }
}

export interface SyncGuardFailure {
  status: 'deferred'
  reason: SyncPushDeferredReason
}

export interface SyncCycleContext {
  deps: SyncEngineBaseDeps
  db: GymLabDB
  accountId: string
  ownerId: string
  deviceId: string
  leaseMs: number
  tick: () => number
  currentMs: () => number
  guard: () => Promise<SyncGuardFailure | null>
  release: () => Promise<void>
  saveState: (patch: SaveSyncStatePatch) => Promise<void>
}

export type StartSyncCycleResult =
  | { ok: true; ctx: SyncCycleContext }
  | {
      ok: false
      status: 'deferred' | 'in_progress'
      reason?: SyncPushDeferredReason
      remaining: number
    }

export const startSyncCycle = async (
  deps: SyncEngineBaseDeps,
): Promise<StartSyncCycleResult> => {
  const db = deps.db
  const nowFn = deps.now ?? (() => new Date())
  const rawNow = (): number => {
    const ms = nowFn().getTime()
    return Number.isFinite(ms) ? Math.floor(ms) : Date.now()
  }
  const initialRaw = rawNow()

  const staticGuard = checkStaticGuards(deps, db)
  if (staticGuard) {
    return { ok: false, status: 'deferred', reason: staticGuard, remaining: 0 }
  }
  const accountId = accountIdFromDbName(db.name)
  if (!accountId || !isValidAccountId(accountId)) {
    return { ok: false, status: 'deferred', reason: 'not_account_db', remaining: 0 }
  }
  if (deps.accountId && deps.accountId.toLowerCase() !== accountId) {
    return { ok: false, status: 'deferred', reason: 'not_account_db', remaining: 0 }
  }
  const sessionGuard = await checkSessionGuard(deps, accountId, new Date(initialRaw))
  if (sessionGuard) {
    return { ok: false, status: 'deferred', reason: sessionGuard, remaining: 0 }
  }
  if (!deps.legacyLinkOwnDownload) {
    // F150 U7 T4b (S14): el programador no toca la base de la cuenta mientras el
    // diario del vínculo está antes del punto sin retorno.
    try {
      const journal = await readLegacyLinkJournal(accountId)
      if (isBeforePointOfNoReturn(journal)) {
        return { ok: false, status: 'deferred', reason: 'legacy_link', remaining: 0 }
      }
    } catch {
      // Sin diario legible: el ciclo normal decide con sus guardias.
    }
  }

  const ownerId = deps.ownerId ?? newOwnerId()
  const leaseMs = deps.lockLeaseMs ?? DEFAULT_LOCK_LEASE_MS
  // Sin tabId explícito (motores sueltos/pruebas), cada ejecución es su propia pestaña.
  const tabId = deps.tabId ?? ownerId
  const acquired = await acquireSyncLock(db, ownerId, leaseMs, initialRaw, tabId)
  if (!acquired.acquired) {
    return {
      ok: false,
      status: 'in_progress',
      remaining: await countLiveOutbox(db),
    }
  }

  let highestMs = acquired.nowMs
  const tick = (): number => {
    highestMs = Math.max(highestMs, rawNow())
    return highestMs
  }
  const guard = async (): Promise<SyncGuardFailure | null> => {
    const reason = checkStaticGuards(deps, db)
    if (reason) return { status: 'deferred', reason }
    const sessionReason = await checkSessionGuard(deps, accountId, new Date(tick()))
    if (sessionReason) return { status: 'deferred', reason: sessionReason }
    const renewed = await renewSyncLock(db, ownerId, leaseMs, tick())
    if (renewed === null) return { status: 'deferred', reason: 'lock_lost' }
    highestMs = Math.max(highestMs, renewed)
    return null
  }
  const ctx: SyncCycleContext = {
    deps,
    db,
    accountId,
    ownerId,
    deviceId: acquired.deviceId,
    leaseMs,
    tick,
    currentMs: () => highestMs,
    guard,
    release: () => releaseSyncLock(db, ownerId),
    saveState: (patch) => saveSyncState(db, patch, highestMs),
  }
  return { ok: true, ctx }
}

// F150 U5: tras un push stale, el pull debe volver a ver el ganador del servidor
// aunque su revisión sea anterior al cursor local de esa tabla.
export const markPullResetTables = async (
  db: GymLabDB,
  tables: Iterable<string>,
): Promise<void> => {
  const unique = [...new Set(tables)]
  if (unique.length === 0) return
  try {
    await db.transaction('rw', stateTable(db), async () => {
      const current = (await stateTable(db).get(STATE_ROW)) as SyncStateRow | undefined
      const nextTables = new Set<string>([...(current?.pullResetTables ?? []), ...unique])
      await stateTable(db).put({
        ...(current ?? { key: STATE_ROW, deviceId: newDeviceId() }),
        key: STATE_ROW,
        pullResetTables: [...nextTables],
      } as SyncStateRow)
    })
  } catch {
    // Estado best-effort: si la base se cerró, el siguiente ciclo lo reintenta.
  }
}
