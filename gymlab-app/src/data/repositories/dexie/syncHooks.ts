// Hooks de sync (F144.7): toda escritura en una tabla sincronizable mantiene
// `updatedAt` y asigna `uid` si la fila es nueva. Un solo punto en vez de repetirlo
// en cada repositorio.
import type { GymLabDB } from './schema'
import { SYNC_TABLES } from './schema'
import { newUid } from './uid'

export const installSyncHooks = (db: GymLabDB): void => {
for (const name of SYNC_TABLES) {
  const table = db.table(name)
  table.hook('creating', (_primKey, obj) => {
    obj.uid ??= newUid()
    obj.updatedAt = new Date().toISOString()
  })
  // Solo un cambio de contenido mueve updatedAt. Asignar `uid` (migración v21) o
  // reescribir una fila sin cambios no debe marcarla como editada.
  table.hook('updating', (mods) => {
    const keys = Object.keys(mods)
    if (keys.length === 0 || keys.every((key) => key === 'uid')) return undefined
    return { ...mods, updatedAt: new Date().toISOString() }
  })
}
}
