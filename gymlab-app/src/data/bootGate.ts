// F149.1 (S3, S4): hechos de la puerta de arranque. La cohorte se decide UNA vez por
// instalación con `accountCohortRepo.decideOnce` después de abrir Dexie; la red de
// seguridad S4 recalcula `hasUserData(snapshot)` en cada arranque sin sesión.
import { STORAGE_KEYS } from '@/contracts/storage'
import { APP_VERSION } from '@/contracts/appVersion'
import { hasUserData, type StoredCohort, type UserDataSnapshot } from '@/domain/accountCohort'
import { decideBootGate, type BootGateOutcome } from '@/domain/bootGate'
import { getAppInfo, isNative } from '@/platform'
import { accountCohortRepo } from './repositories/dexie/accountCohortRepo'
import { db } from './repositories/dexie/db'
import { readLegacyLinked } from './bootGateLinked'

export interface BootGateDeps {
  ensureDbOpen: () => Promise<void>
  decideCohort: (now: Date, appVersion: string) => Promise<StoredCohort>
  readSnapshot: () => Promise<UserDataSnapshot>
  readLegacyLinked: () => boolean | Promise<boolean>
  hasActiveWorkout: () => boolean
  resolveAppVersion: () => Promise<string>
  now: () => Date
  isLinkPending?: () => Promise<boolean> | boolean
}

export interface BootGateResolution {
  outcome: BootGateOutcome
  cohort: StoredCohort['cohort'] | null
  anonymousHasUserData: boolean
  legacyLinked: boolean
  linkPending?: boolean
}

export interface BootGateResolver {
  resolve: (hasLocalSession: boolean, authAvailable?: boolean) => Promise<BootGateResolution>
}

type ReadableStorage = Pick<Storage, 'getItem'>

const defaultStorage = (): ReadableStorage | undefined => {
  try {
    return typeof globalThis.localStorage === 'undefined' ? undefined : globalThis.localStorage
  } catch {
    return undefined
  }
}

// S7: un entreno en curso (persistido en localStorage) no se interrumpe nunca con el
// muro de login; cuenta como dato anónimo para la puerta.
export const hasPersistedActiveWorkout = (
  storage: ReadableStorage | undefined = defaultStorage(),
): boolean => {
  try {
    const raw = storage?.getItem(STORAGE_KEYS.activeWorkout)
    if (!raw) return false
    const parsed = JSON.parse(raw) as { state?: { startedAt?: unknown } }
    return typeof parsed?.state?.startedAt === 'string'
  } catch {
    return false
  }
}

// En nativo manda la versión real de la app (misma que Ajustes); en web/PWA el respaldo.
export const resolveAppVersion = async (): Promise<string> => {
  if (!isNative()) return APP_VERSION
  try {
    const info = await getAppInfo()
    return info.version || APP_VERSION
  } catch {
    return APP_VERSION
  }
}

export const defaultBootGateDeps: BootGateDeps = {
  ensureDbOpen: async () => {
    await db.open()
  },
  decideCohort: (now, appVersion) => accountCohortRepo.decideOnce(now, appVersion),
  readSnapshot: () => accountCohortRepo.snapshot(),
  readLegacyLinked: async () => {
    if (readLegacyLinked()) return true
    // F150 U7 T4b (S9): si localStorage no tiene la marca (cuota), manda el diario
    // en IndexedDB: una cuenta que pasó el punto sin retorno ya vinculó.
    try {
      const { hasCompletedLegacyLinkJournal } = await import('./legacyLink/journal')
      return await hasCompletedLegacyLinkJournal()
    } catch {
      return false
    }
  },
  hasActiveWorkout: () => hasPersistedActiveWorkout(),
  resolveAppVersion,
  now: () => new Date(),
  isLinkPending: async () => {
    const { isLegacyLinkPendingAtBoot } = await import('./accountSessionLink')
    return isLegacyLinkPendingAtBoot()
  },
}

export const createBootGateResolver = (
  overrides: Partial<BootGateDeps> = {},
): BootGateResolver => {
  const deps: BootGateDeps = { ...defaultBootGateDeps, ...overrides }
  let cohortPromise: Promise<StoredCohort['cohort']> | null = null

  // Una sola decisión por arranque, siempre después de abrir Dexie y antes de decidir
  // qué pantalla mostrar (S3). Las resoluciones posteriores reutilizan la cohorte.
  const cohortOnce = (): Promise<StoredCohort['cohort']> => {
    cohortPromise ??= (async () => {
      await deps.ensureDbOpen()
      const appVersion = await deps.resolveAppVersion()
      const stored = await deps.decideCohort(deps.now(), appVersion)
      return stored.cohort
    })()
    return cohortPromise
  }

  return {
    resolve: async (hasLocalSession, authAvailable = true) => {
      const cohort = await cohortOnce()
      if (hasLocalSession) {
        let linkPending = false
        try {
          linkPending = deps.isLinkPending ? await deps.isLinkPending() : false
        } catch {
          linkPending = false
        }
        return {
          outcome: linkPending ? 'app-link' : 'app-account',
          cohort,
          anonymousHasUserData: false,
          legacyLinked: false,
          ...(linkPending ? { linkPending: true } : {}),
        }
      }
      const snapshot = await deps.readSnapshot()
      const data = hasUserData(snapshot)
      const legacyLinked = await deps.readLegacyLinked()
      const anonymousHasUserData = data || deps.hasActiveWorkout()
      const outcome = decideBootGate({
        hasLocalSession: false,
        cohort,
        anonymousHasUserData,
        legacyLinked,
        authAvailable,
      })
      return { outcome, cohort, anonymousHasUserData, legacyLinked }
    },
  }
}
