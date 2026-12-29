// F150 U4: puerto del reset con sesion activa. Corre la subida y solo devuelve
// 'confirmed' si el servidor confirmo toda la cola, no queda nada pending/failed y la
// cuenta tiene marca de primera subida (U7). Sin esa marca, una cola vacia no prueba
// que la nube tenga todos los datos: el reset sigue bloqueado.
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { dbNameFor, isAccountDbName, isValidAccountId } from '@/domain/accountDb'
import type { AuthSession } from '@/domain/auth'
import {
  isSyncBootstrapped,
  type SyncOutboxRow,
  type SyncTombstoneRow,
  type SyncStateRow,
  type SyncPushTransport,
} from '@/domain/sync'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { createPushEngine, type PushEngineDeps } from './push'
import type { ResetUploadOutcome, ResetUploadPort } from '@/data/maintenance/resetUpload'

export interface ResetUploadPortDeps {
  accountsEnabled?: () => boolean
  readSession?: () => Promise<{ sessionActive: boolean; activeAccountId: string | null }>
  getDb?: () => Promise<GymLabDB>
  getSession?: () => Promise<AuthSession | null>
  transport?: SyncPushTransport
  isSessionValid?: PushEngineDeps['isSessionValid']
  isActiveWorkout?: PushEngineDeps['isActiveWorkout']
  isReadOnly?: PushEngineDeps['isReadOnly']
  isResetInProgress?: PushEngineDeps['isResetInProgress']
  isRestoreInProgress?: PushEngineDeps['isRestoreInProgress']
  now?: PushEngineDeps['now']
  isBootstrapped?: (db: GymLabDB) => Promise<boolean>
}

const defaultIsBootstrapped = async (db: GymLabDB): Promise<boolean> => {
  const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
  return isSyncBootstrapped(state)
}

const errorCodeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string'
    ? String((error as { code?: string }).code)
    : ''

export const createResetUploadPort = (
  deps: ResetUploadPortDeps = {},
): ResetUploadPort => async (): Promise<ResetUploadOutcome> => {
  const accountsEnabled = deps.accountsEnabled ?? accountsUiEnabled
  if (!accountsEnabled()) return 'unavailable'

  const readSession = deps.readSession ?? (async () => {
    const { readResetSession } = await import('@/data/accountReset')
    return readResetSession()
  })
  const session = await readSession()
  if (!session.sessionActive || !isValidAccountId(session.activeAccountId)) return 'unavailable'
  const accountId = session.activeAccountId.toLowerCase()

  let db: GymLabDB
  try {
    db = deps.getDb
      ? await deps.getDb()
      : (await import('@/data/repositories/dexie/db')).db
  } catch {
    return 'unavailable'
  }
  if (!isAccountDbName(db.name) || db.name !== dbNameFor(accountId)) return 'unavailable'

  const getSession =
    deps.getSession ??
    (async () => {
      const { authRepo } = await import('@/data/repositories/authRepo')
      return authRepo.getSession()
    })
  let authSession: AuthSession | null
  try {
    authSession = await getSession()
  } catch (error) {
    return errorCodeOf(error) === 'network' ? 'offline' : 'unavailable'
  }
  if (!authSession) return 'unavailable'
  if (authSession.userId.toLowerCase() !== accountId) return 'failed'

  const push = createPushEngine({
    db,
    ...(deps.transport ? { transport: deps.transport } : {}),
    accountId,
    getSession,
    ...(deps.isSessionValid ? { isSessionValid: deps.isSessionValid } : {}),
    ...(deps.isActiveWorkout ? { isActiveWorkout: deps.isActiveWorkout } : {}),
    ...(deps.isReadOnly ? { isReadOnly: deps.isReadOnly } : {}),
    ...(deps.isResetInProgress ? { isResetInProgress: deps.isResetInProgress } : {}),
    ...(deps.isRestoreInProgress ? { isRestoreInProgress: deps.isRestoreInProgress } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    accountsEnabled,
  })
  const result = await push.push()
  if (result.status === 'offline') return 'offline'
  if (result.status !== 'done') return 'failed'

  const outbox = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
  if (outbox.some((entry) => entry.status === 'pending' || entry.status === 'failed')) {
    return 'failed'
  }
  const tombstones = (await db.table('syncTombstones').toArray()) as SyncTombstoneRow[]
  if (tombstones.some((stone) => typeof stone.pushedAt !== 'string' || stone.pushedAt === '')) {
    return 'failed'
  }
  const bootstrapped = deps.isBootstrapped
    ? await deps.isBootstrapped(db)
    : await defaultIsBootstrapped(db)
  if (!bootstrapped) return 'unavailable'
  return 'confirmed'
}

export const runDefaultResetUpload = (): Promise<ResetUploadOutcome> =>
  createResetUploadPort()()

// F150 U5: composición del ciclo completo (push + pull) para los disparadores de
// U6; se re-exporta desde el chunk diferido del puerto para conservar el módulo
// fuera del grafo estático de arranque.
export { runSyncCycle, type SyncCycleDeps, type SyncCycleResult } from './cycle'
