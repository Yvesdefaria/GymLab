// Hooks de sync (F144.7, ampliados en F148.5 b a SYNCABLE_TABLES): toda escritura en una tabla sincronizable mantiene
// `updatedAt` y asigna `uid` si la fila es nueva. Un solo punto en vez de repetirlo
// en cada repositorio. F150 U2 suma los singletons sin uid (activeProgram y meta
// sincronizada), que llevan clave natural y solo marca de edición.
import type { GymLabDB } from './schema'
import { SYNCABLE_TABLES } from '@/domain/syncableTables'
import { isSyncedMetaKey } from '@/domain/metaKeys'
import { newUid } from './uid'

// Dexie expone `mode: 'readwrite'` también dentro del upgrade; la transacción nativa de
// IndexedDB es la que dice `versionchange` (verificado en F148.5 b).
const isMigration = (tx: unknown): boolean =>
  (tx as { idbtrans?: IDBTransaction } | undefined)?.idbtrans?.mode === 'versionchange'

// F148.5 (e): una restauración de backup (C5) conserva el `updatedAt` de cada fila; si
// no, un backup viejo le ganaría a ediciones reales con «gana lo más reciente» (C7).
// Solo la transacción marcada explícitamente por `importBackup` tiene ese permiso.
const restoreTransactions = new WeakSet<object>()

export const markRestoreTransaction = (tx: object): void => {
  restoreTransactions.add(tx)
}

// Recorre toda la cadena de transacciones padre: una escritura anidada a cualquier
// profundidad dentro de la restauración conserva el permiso.
const isRestore = (tx: unknown): boolean => {
  let current: unknown = tx
  while (current && typeof current === 'object') {
    if (restoreTransactions.has(current)) return true
    current = (current as { parent?: object }).parent
  }
  return false
}

export const installSyncHooks = (db: GymLabDB): void => {
  const stampOnCreate = (obj: Record<string, unknown>, tx: unknown): void => {
    // Una migración (transacción `versionchange`) decide sus propios timestamps; una
    // restauración respeta el que trae la fila y solo rellena si falta.
    if (isMigration(tx) || isRestore(tx)) {
      obj.updatedAt ??= new Date().toISOString()
      return
    }
    obj.updatedAt = new Date().toISOString()
  }

  // Solo un cambio de contenido mueve updatedAt. Asignar `uid` (migración v21) o
  // reescribir una fila sin cambios no debe marcarla como editada.
  const stampOnUpdate = (
    mods: Record<string, unknown>,
    tx: unknown,
    applies = true,
  ): Partial<Record<string, unknown>> | undefined => {
    // Las migraciones rellenan `updatedAt` con la fecha original del dato: no re-estampar.
    if (!applies || isMigration(tx)) return undefined
    // Restauración: nunca re-estampa. La fila del backup trae su `updatedAt` (que manda)
    // o conserva el que ya tenía; Dexie pasa solo el diff, así que un `updatedAt` igual
    // no aparece en `mods`, y las migraciones de datos viejos dentro de la restauración
    // (p. ej. notas de journal → workouts.notes) no deben hacer ganar a esas filas.
    if (isRestore(tx)) return undefined
    const keys = Object.keys(mods)
    if (keys.length === 0 || keys.every((key) => key === 'uid')) return undefined
    return { ...mods, updatedAt: new Date().toISOString() }
  }

  for (const name of SYNCABLE_TABLES) {
    const table = db.table(name)
    table.hook('creating', (_primKey, obj, tx) => {
      obj.uid ??= newUid()
      stampOnCreate(obj as Record<string, unknown>, tx)
    })
    table.hook('updating', (mods, _primKey, _obj, tx) =>
      stampOnUpdate(mods as Record<string, unknown>, tx),
    )
  }

  // C3: singletons sin uid. `activeProgram` y las claves sincronizadas de `meta` ganan
  // updatedAt para C7; las claves de dispositivo nunca lo llevan.
  const activeProgram = db.table('activeProgram')
  activeProgram.hook('creating', (_primKey, obj, tx) => {
    stampOnCreate(obj as Record<string, unknown>, tx)
  })
  activeProgram.hook('updating', (mods, _primKey, _obj, tx) =>
    stampOnUpdate(mods as Record<string, unknown>, tx),
  )

  const meta = db.table('meta')
  meta.hook('creating', (_primKey, obj, tx) => {
    if (!isSyncedMetaKey(String(obj.key ?? ''))) return
    stampOnCreate(obj as Record<string, unknown>, tx)
  })
  meta.hook('updating', (mods, primKey, obj, tx) => {
    const modKey = (mods as Record<string, unknown>).key
    const key = typeof modKey === 'string' ? modKey : String(primKey)
    if (!isSyncedMetaKey(key)) return undefined
    if (isMigration(tx) || isRestore(tx)) return undefined
    const changes = mods as Record<string, unknown>
    const previous = (obj ?? {}) as Record<string, unknown>
    const contentChanged = Object.entries(changes).some(
      ([field, value]) => field !== 'updatedAt' && !Object.is(value, previous[field]),
    )
    if (!contentChanged) {
      // Reescribir el mismo valor (p. ej. put sin diff) no mueve la marca de edición;
      // si el put omite updatedAt, se conserva el que ya tenía la fila.
      return 'updatedAt' in changes ? { updatedAt: previous.updatedAt } : undefined
    }
    return stampOnUpdate(changes, tx, true)
  })
}
