// F150 U6: observación reactiva de la outbox sin sondeo. La captura (middleware
// dbcore) escribe en syncOutbox con peticiones IDB crudas dentro de la misma
// transacción del usuario: Dexie no observa esas escrituras y además cachea el
// resultado de sus subconsultas dentro de liveQuery. Por eso:
// - se toca (count) cada tabla capturable: el mutate del usuario sí es observable y
//   re-ejecuta la consulta;
// - se lee syncOutbox con una lectura IDB directa (sin caché de Dexie) para ver el
//   contenido real ya confirmado;
// - se consulta syncOutbox por Dexie (resultado descartado) para registrar su
//   observabilidad: los cambios que hace el propio sync (sent, superseded, estado)
//   también refrescan el estado visible.
import { liveQuery, type Subscription } from 'dexie'
import { SYNC_CAPTURE_TABLES, type SyncOutboxRow } from '@/domain/sync'
import type { GymLabDB } from '@/data/repositories/dexie/schema'

const readOutboxRaw = (db: GymLabDB): Promise<SyncOutboxRow[]> =>
  new Promise((resolve, reject) => {
    try {
      const idb = db.backendDB()
      const tx = idb.transaction('syncOutbox', 'readonly')
      const request = tx.objectStore('syncOutbox').getAll()
      request.onsuccess = () => resolve(request.result as SyncOutboxRow[])
      request.onerror = () => reject(request.error)
      tx.onabort = () => reject(tx.error)
    } catch (error) {
      reject(error)
    }
  })

const observeCaptures = (db: GymLabDB): Promise<unknown> =>
  Promise.all([
    ...SYNC_CAPTURE_TABLES.map((name) => db.table(name).count()),
    // Solo para registrar la observabilidad de syncOutbox; el valor se descarta.
    db.table('syncOutbox').toArray(),
  ])

export const readOutboxObserved = async (db: GymLabDB): Promise<SyncOutboxRow[]> => {
  await observeCaptures(db)
  const rows = await readOutboxRaw(db)
  return rows.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

export const watchOutboxLive = (
  db: GymLabDB,
  onRows: (rows: SyncOutboxRow[]) => void,
): (() => void) => {
  const subscription: Subscription = liveQuery(() => readOutboxObserved(db)).subscribe({
    next: onRows,
  })
  return () => subscription.unsubscribe()
}
