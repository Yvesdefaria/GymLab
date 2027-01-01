// Hooks de sync (F144.7, ampliados F148.5 b, F150 U2/U3): toda escritura en una tabla
// sincronizable mantiene `updatedAt`/`uid`. La captura hacia la outbox vive en
// `syncCapture.ts` (middleware dbcore) y se carga de forma diferida solo en bases de
// cuenta con la UI de cuentas encendida, antes de abrir la base.
import type { GymLabDB } from './schema'
import { SYNCABLE_TABLES } from '@/domain/syncableTables'
import { isDeviceOnlyField } from '@/domain/syncDeviceFields'
import { isSyncedMetaKey } from '@/domain/metaKeys'
import { newUid } from './uid'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { isAccountDbName } from '@/domain/accountDb'
import {
  isSyncSuppressed,
  markRemoteApplyTransaction,
  markRestoreTransaction,
} from './syncMarks'

export { markRemoteApplyTransaction, markRestoreTransaction }

const installed = new WeakSet<object>()

export const installSyncHooks = (db: GymLabDB): void => {
  if (installed.has(db)) return
  installed.add(db)

  // La captura pesada se importa recién si esta base puede tener motor de sync. El
  // wrapper de `open` garantiza que el middleware quede registrado antes de abrir y
  // antes de cualquier transacción (incluidas las aperturas automáticas de Dexie).
  let captureLoad: Promise<void> | null = null
  const ensureCapture = (): Promise<void> => {
    if (!isAccountDbName(db.name) || !accountsUiEnabled()) return Promise.resolve()
    captureLoad ??= import('./syncCapture')
      .then(({ installSyncCapture }) => {
        installSyncCapture(db)
      })
      .catch((error: unknown) => {
        // Un fallo de carga no queda cacheado: el próximo open lo reintenta. La base no
        // se abre sin captura (la apertura rechaza y el arranque muestra su error).
        captureLoad = null
        console.error('[gymlab:sync] no se pudo cargar la captura de sincronización', error)
        throw error
      })
    return captureLoad
  }
  const originalOpen = db.open as unknown as (...args: unknown[]) => Promise<unknown>
  const wrapped = db as unknown as { open: (...args: unknown[]) => Promise<unknown> }
  wrapped.open = (...args: unknown[]) =>
    ensureCapture().then(() => originalOpen.apply(db, args))

  const stampOnCreate = (obj: Record<string, unknown>, tx: unknown): void => {
    // Una migración decide sus propios timestamps; restauración/remoto/reseed respeta
    // el que trae la fila y solo rellena si falta.
    if (isSyncSuppressed(tx)) {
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
    previous?: Record<string, unknown>,
    table?: string,
  ): Partial<Record<string, unknown>> | undefined => {
    // Migraciones, restauración y aplicación remota nunca re-estampan (la fila trae su
    // `updatedAt` o conserva el que ya tenía; Dexie pasa solo el diff).
    if (!applies || isSyncSuppressed(tx)) return undefined
    // `uid`, `updatedAt` y los campos de dispositivo/caché de la tabla no son ediciones
    // del usuario: asignarlos (p. ej. profile.userId al abrir la cuenta) no re-estampa.
    const ignored = (key: string): boolean =>
      key === 'uid' || key === 'updatedAt' || (table !== undefined && isDeviceOnlyField(table, key))
    const keys = Object.keys(mods)
    if (keys.length === 0 || keys.every(ignored)) {
      return undefined
    }
    if (
      previous &&
      keys.every(
        (key) => ignored(key) || JSON.stringify(mods[key]) === JSON.stringify(previous[key]),
      )
    ) {
      return undefined
    }
    return { ...mods, updatedAt: new Date().toISOString() }
  }

  for (const name of SYNCABLE_TABLES) {
    const table = db.table(name)
    table.hook('creating', (_primKey, obj, tx) => {
      obj.uid ??= newUid()
      stampOnCreate(obj as Record<string, unknown>, tx)
    })
    table.hook('updating', (mods, _primKey, obj, tx) =>
      stampOnUpdate(
        mods as Record<string, unknown>,
        tx,
        true,
        obj as Record<string, unknown>,
        name,
      ),
    )
  }

  // C3: singletons sin uid. `activeProgram` y las claves sincronizadas de `meta` ganan
  // updatedAt para C7; las claves de dispositivo nunca lo llevan.
  const activeProgram = db.table('activeProgram')
  activeProgram.hook('creating', (_primKey, obj, tx) => {
    stampOnCreate(obj as Record<string, unknown>, tx)
  })
  activeProgram.hook('updating', (mods, _primKey, obj, tx) =>
    stampOnUpdate(
      mods as Record<string, unknown>,
      tx,
      true,
      obj as Record<string, unknown>,
    ),
  )

  // C3: notas por ejercicio (clave natural ex:<exerciseId>) con marca de edición.
  const exerciseNotes = db.table('exerciseNotes')
  exerciseNotes.hook('creating', (_primKey, obj, tx) => {
    stampOnCreate(obj as Record<string, unknown>, tx)
  })
  exerciseNotes.hook('updating', (mods, _primKey, obj, tx) =>
    stampOnUpdate(
      mods as Record<string, unknown>,
      tx,
      true,
      obj as Record<string, unknown>,
    ),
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
    if (isSyncSuppressed(tx)) return undefined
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
