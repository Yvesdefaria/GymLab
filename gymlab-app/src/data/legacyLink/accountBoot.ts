// F150 U7: arranque de cuenta con el motor de vínculo encendido: restaura las
// claves de navegador archivadas y abre la espera de logros de la primera descarga
// (S11). La carga deviceMetaCarry en un solo import diferido para no sumar peso a
// la entrada cuando las cuentas están apagadas.
import type Dexie from 'dexie'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { SafeStorage } from '@/data/browserStorage'
import { restoreArchivedBrowserStorage } from './browserStorageMove'
import { readLegacyLinkJournal } from './journal'
import { startInitialPullHold } from '@/data/sync/initialPullHold'
import { ANON_DB_NAME, isAccountDbName } from '@/domain/accountDb'

export const prepareAccountBoot = async (
  target: Dexie,
  storage: SafeStorage,
  nowIso: string = new Date().toISOString(),
): Promise<void> => {
  // Las claves movidas en el vínculo quedan archivadas hasta que el vínculo
  // termina: reabrir a mitad de la primera subida no las devuelve al storage
  // global (S8/S9: el teléfono ya no las expone mientras se está vinculando).
  let restore = true
  const accountId =
    isAccountDbName(target.name) && typeof target.name === 'string'
      ? target.name.slice(`${ANON_DB_NAME}__`.length)
      : null
  if (accountId) {
    try {
      const journal = await readLegacyLinkJournal(accountId)
      if (journal && journal.phase !== 'done') restore = false
    } catch {
      // Sin diario legible: comportamiento normal de arranque de cuenta.
    }
  }
  if (restore) {
    try {
      await restoreArchivedBrowserStorage(target, storage)
    } catch {
      // Sin claves archivadas o base aún sin abrir: se reintenta en el próximo arranque.
    }
  }
  try {
    await startInitialPullHold(target as unknown as GymLabDB, nowIso)
  } catch {
    // Best-effort.
  }
}
