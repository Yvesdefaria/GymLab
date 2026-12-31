// F150 U7: arranque de cuenta con el motor de vínculo encendido: restaura las
// claves de navegador archivadas y abre la espera de logros de la primera descarga
// (S11). La carga deviceMetaCarry en un solo import diferido para no sumar peso a
// la entrada cuando las cuentas están apagadas.
import type Dexie from 'dexie'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { SafeStorage } from '@/data/browserStorage'
import { restoreArchivedBrowserStorage } from './browserStorageMove'
import { startInitialPullHold } from '@/data/sync/initialPullHold'

export const prepareAccountBoot = async (
  target: Dexie,
  storage: SafeStorage,
  nowIso: string = new Date().toISOString(),
): Promise<void> => {
  try {
    await restoreArchivedBrowserStorage(target, storage)
  } catch {
    // Sin claves archivadas o base aún sin abrir: se reintenta en el próximo arranque.
  }
  try {
    await startInitialPullHold(target as unknown as GymLabDB, nowIso)
  } catch {
    // Best-effort.
  }
}
