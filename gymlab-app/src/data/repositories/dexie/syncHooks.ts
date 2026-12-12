// Hooks de sync (F144.7, ampliados en F148.5 b a SYNCABLE_TABLES): toda escritura en una tabla sincronizable mantiene
// `updatedAt` y asigna `uid` si la fila es nueva. Un solo punto en vez de repetirlo
// en cada repositorio.
import type { GymLabDB } from './schema'
import { SYNCABLE_TABLES } from '@/domain/syncableTables'
import { newUid } from './uid'

// Dexie expone `mode: 'readwrite'` también dentro del upgrade; la transacción nativa de
// IndexedDB es la que dice `versionchange` (verificado en F148.5 b).
const isMigration = (tx: unknown): boolean =>
  (tx as { idbtrans?: IDBTransaction } | undefined)?.idbtrans?.mode === 'versionchange'

export const installSyncHooks = (db: GymLabDB): void => {
for (const name of SYNCABLE_TABLES) {
  const table = db.table(name)
  table.hook('creating', (_primKey, obj, tx) => {
    obj.uid ??= newUid()
    // Una migración (transacción `versionchange`) decide sus propios timestamps.
    if (isMigration(tx)) {
      obj.updatedAt ??= new Date().toISOString()
      return
    }
    obj.updatedAt = new Date().toISOString()
  })
  // Solo un cambio de contenido mueve updatedAt. Asignar `uid` (migración v21) o
  // reescribir una fila sin cambios no debe marcarla como editada.
  table.hook('updating', (mods, _primKey, _obj, tx) => {
    // Las migraciones rellenan `updatedAt` con la fecha original del dato: no re-estampar.
    if (isMigration(tx)) return undefined
    const keys = Object.keys(mods)
    if (keys.length === 0 || keys.every((key) => key === 'uid')) return undefined
    return { ...mods, updatedAt: new Date().toISOString() }
  })
}
}
