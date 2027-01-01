// F150 U7 (S1, S4, S9): aplicar la sesión respetando el estado «sin decidir» del
// vínculo de datos del teléfono. Con datos de usuario en la base anónima y sin
// decisión, la app sigue en la base anónima (no se abre ni se toca la de la
// cuenta). Sin datos anónimos va directo a la cuenta como siempre. Al cambiar de
// cuenta o cerrar sesión archiva las claves de navegador del usuario en su base.
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { STORAGE_KEYS } from '@/contracts/storage'
import { dbNameFor } from '@/domain/accountDb'
import type { AuthSession } from '@/domain/auth'
import { applySession, defaultAccountSwitchDeps, type AccountSwitchDeps } from './accountSession'
import { readAnonDatabase, rawUserCounts } from './legacyLink/anonDb'
import { readLegacyLinkJournal } from './legacyLink/journal'
import { ensureLegacyLinkJournal } from './legacyLink/engine'
import { archiveBrowserStorageForAccountDb } from './legacyLink/browserStorageMove'
import { readLegacyLinked } from './bootGateLinked'
import { shouldReturnToAnonAfterLinkFailure } from '@/domain/legacyLink'
import type { SafeStorage } from './browserStorage'

export type LinkedApplyOutcome = 'switched' | 'unchanged' | 'pending'

export interface LinkedSessionDeps extends AccountSwitchDeps {
  storage?: SafeStorage
  readAnonHasUserData?: () => Promise<boolean>
  now?: () => Date
  accountsEnabled?: () => boolean
}

const readAnonData = async (storage?: SafeStorage): Promise<boolean> => {
  const raw = await readAnonDatabase()
  const counts = rawUserCounts(raw)
  if (counts.hasData) return true
  // Un borrador de entreno activo en storage también es dato del usuario.
  if (storage) {
    try {
      const draft = storage.getItem(STORAGE_KEYS.activeWorkout)
      if (draft) {
        const parsed = JSON.parse(draft) as { state?: { startedAt?: unknown } }
        if (typeof parsed?.state?.startedAt === 'string') return true
      }
    } catch {
      // Sin borrador legible.
    }
  }
  return false
}

export const applySessionWithLink = (
  session: AuthSession | null,
  deps: LinkedSessionDeps = defaultAccountSwitchDeps,
): LinkedApplyOutcome | Promise<LinkedApplyOutcome> => {
  if (!(deps.accountsEnabled ?? accountsUiEnabled)()) {
    return applySession(session, deps)
  }
  return applyLinkedSession(session, deps)
}

const applyLinkedSession = async (
  session: AuthSession | null,
  deps: LinkedSessionDeps,
): Promise<LinkedApplyOutcome> => {
  const current = deps.currentAccountId()
  const next = session?.userId.toLowerCase() ?? null
  const storage = deps.storage

  if (session === null) {
    if (current !== null) {
      // F150 U7: si el vínculo no llegó a mover las claves (fallo o «Ahora no» antes
      // de vaciar la base anónima), siguen siendo del teléfono: archivar en la cuenta
      // las borraría del storage global sin que la base anónima las tenga.
      let linkedForStorage = true
      try {
        const journal = await readLegacyLinkJournal(current)
        if (journal && journal.phase !== 'emptied' && journal.phase !== 'uploading' && journal.phase !== 'done') {
          linkedForStorage = false
        }
      } catch {
        linkedForStorage = true
      }
      if (linkedForStorage) {
        await archiveBrowserStorageForAccountDb(current, dbNameFor, storage)
      }
    }
    return applySession(null, deps)
  }

  if (next === current) return 'unchanged'

  if (current !== null) {
    // Otra cuenta en el mismo teléfono: sus claves de navegador no viajan.
    await archiveBrowserStorageForAccountDb(current, dbNameFor, storage)
    return applySession(session, deps)
  }

  const now = deps.now ?? (() => new Date())
  const journal = await readLegacyLinkJournal(next as string)
  if (journal) {
    const accountId = next as string
    if (journal.phase === 'done') {
      // Ya vinculó esta cuenta: entra normal, sin repetir unión ni subida.
      return applySession(session, deps)
    }
    if (journal.decision && journal.phase !== 'cancelled') {
      // F150 U7 L6: un fallo anterior a `linked` deja la app en la base anónima
      // (la persona ve sus datos); el reintento explícito vuelve a abrir la cuenta.
      if (shouldReturnToAnonAfterLinkFailure(journal)) return 'pending'
      // Decisión tomada: la app pasa a la base de la cuenta y el motor reanuda.
      return applySession(session, deps)
    }
    if (journal.phase === 'cancelled') {
      await ensureLegacyLinkJournal(accountId, now())
    }
    // Sin decisión (undecida, sondeando o fallo de sonda): sigue en la anónima.
    return 'pending'
  }

  const anonHasData = deps.readAnonHasUserData
    ? await deps.readAnonHasUserData()
    : await readAnonData(storage)
  if (!anonHasData && !readLegacyLinked(storage)) {
    return applySession(session, deps)
  }
  if (!anonHasData && readLegacyLinked(storage)) {
    // Base anónima ya vacía (vinculada): comportamiento de cuenta nueva.
    return applySession(session, deps)
  }
  await ensureLegacyLinkJournal(next as string, now())
  return 'pending'
}

// La puerta de arranque consulta si hay un vínculo sin decidir o en curso sobre la
// base anónima (cold start con sesión persistida).
export const isLegacyLinkPendingAtBoot = async (): Promise<boolean> => {
  if (!accountsUiEnabled()) return false
  const journal = await readLegacyLinkJournalByAny()
  return journal
}

const readLegacyLinkJournalByAny = async (): Promise<boolean> => {
  const { hasPendingLegacyLink } = await import('./legacyLink/journal')
  const { bootAccountId } = await import('./activeAccount')
  if (bootAccountId() !== null) return false
  return hasPendingLegacyLink()
}
