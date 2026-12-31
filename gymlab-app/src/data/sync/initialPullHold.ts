// F150 U7 (S11): espera de logros durante la primera descarga completa de una base
// de cuenta que nunca sincronizó. La base de datos no tiene historial todavía; si
// se evaluaran logros o se crearan las bases de `meta` ahora, la hora nueva pisaría
// las buenas de la nube y se premiaría historial viejo.
//
// Nunca bloquea para siempre: la espera se suelta al terminar la descarga (aunque
// venga vacía), ante error/offline/sesión vencida, al vaciar la cuenta o por tope de
// tiempo. El registro vive en `syncState` (base de la cuenta), sin versión nueva.
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { isAccountDbName } from '@/domain/accountDb'
import type { SyncStateRow } from '@/domain/sync'
import {
  INITIAL_PULL_HOLD_MAX_MS,
  INITIAL_PULL_HOLD_ROW,
  isInitialPullHoldActive,
  type InitialPullHold,
} from '@/domain/initialPullHold'

export { INITIAL_PULL_HOLD_ROW, INITIAL_PULL_HOLD_MAX_MS, type InitialPullHold }

type StateTable = {
  get(key: string): Promise<unknown>
  put(row: unknown): Promise<unknown>
}

const stateTable = (db: GymLabDB): StateTable => db.table('syncState') as unknown as StateTable

export const readInitialPullHold = async (db: GymLabDB): Promise<InitialPullHold | null> => {
  try {
    const row = (await stateTable(db).get(INITIAL_PULL_HOLD_ROW)) as
      | Partial<SyncStateRow>
      | undefined
    const hold = row?.initialPullHold as Partial<InitialPullHold> | undefined
    if (!hold || typeof hold.startedAt !== 'string') return null
    return {
      pending: hold.pending === true,
      startedAt: hold.startedAt,
      ...(typeof hold.settledAt === 'string' ? { settledAt: hold.settledAt } : {}),
      ...(typeof hold.reason === 'string' ? { reason: hold.reason } : {}),
    }
  } catch {
    return null
  }
}

// Solo crea la espera si nunca hubo un registro en esta base (primera vez que se
// abre una base de cuenta). Una vez resuelta no se vuelve a activar sola.
export const startInitialPullHold = async (
  db: GymLabDB,
  nowIso: string,
  reason = 'first_sync',
): Promise<void> => {
  if (!accountsUiEnabled() || !isAccountDbName(db.name)) return
  try {
    const existing = await readInitialPullHold(db)
    if (existing) return
    await stateTable(db).put({
      key: INITIAL_PULL_HOLD_ROW,
      initialPullHold: { pending: true, startedAt: nowIso, reason },
    })
  } catch {
    // Estado best-effort: sin registro no hay espera y los logros siguen como siempre.
  }
}

// Fuerza la espera mientras hay una descarga en curso (p. ej. vínculo con datos en
// la cuenta); conserva el startedAt de una espera ya abierta.
export const forceInitialPullHold = async (
  db: GymLabDB,
  nowIso: string,
  reason = 'link_download',
): Promise<void> => {
  if (!accountsUiEnabled() || !isAccountDbName(db.name)) return
  try {
    const existing = await readInitialPullHold(db)
    await stateTable(db).put({
      key: INITIAL_PULL_HOLD_ROW,
      initialPullHold: {
        pending: true,
        startedAt: existing?.startedAt ?? nowIso,
        reason,
      },
    })
  } catch {
    // Best-effort.
  }
}

export const releaseInitialPullHold = async (
  db: GymLabDB,
  reason: string,
  nowIso: string,
): Promise<void> => {
  try {
    const existing = await readInitialPullHold(db)
    if (!existing) return
    if (!existing.pending && existing.settledAt) return
    await stateTable(db).put({
      key: INITIAL_PULL_HOLD_ROW,
      initialPullHold: {
        pending: false,
        startedAt: existing.startedAt,
        settledAt: nowIso,
        reason,
      },
    })
    // S13: lo que se evalúe con actividad anterior a este cierre se guarda sin
    // celebrar; lo que se gane después celebra como siempre.
    await stateTable(db).put({
      key: 'achievementSilence',
      achievementSilentBefore: nowIso,
    })
  } catch {
    // Best-effort: el tope de tiempo también la suelta.
  }
}

export const isAchievementWritesHeld = async (
  db: GymLabDB,
  nowMs: number = Date.now(),
): Promise<boolean> => {
  if (!accountsUiEnabled() || !isAccountDbName(db.name)) return false
  const hold = await readInitialPullHold(db)
  return isInitialPullHoldActive(hold, nowMs)
}
