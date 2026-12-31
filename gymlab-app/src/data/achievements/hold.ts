// F150 U7 (S11): espera de logros durante la primera descarga. Módulo pequeño
// (sin claimsWriter) para que el servicio de claims pueda cargarse diferido.
import { db } from '@/data/repositories/dexie/db'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { isAccountDbName } from '@/domain/accountDb'

export const isAchievementWritesHeld = async (
  nowMs: number = Date.now(),
): Promise<boolean> => {
  if (!accountsUiEnabled() || !isAccountDbName(db.name)) return false
  try {
    const row = (await db.table('syncState').get('initialPullHold')) as
      | { initialPullHold?: { pending?: boolean; startedAt?: string } }
      | undefined
    const hold = row?.initialPullHold
    if (!hold?.pending || typeof hold.startedAt !== 'string') return false
    const started = Date.parse(hold.startedAt)
    return Number.isFinite(started) && nowMs - started < 600_000
  } catch {
    return false
  }
}
