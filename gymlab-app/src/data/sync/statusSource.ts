// F150 U6 (S5): lectura reactiva de syncState y la outbox de la base activa.
// Vive en data/ porque la UI/hooks no importan `db` directamente; el hook
// useSyncStatus la usa como querier de useLiveQuery. La outbox se lee junto con la
// observabilidad de las tablas capturables (ver outboxWatch).
import { db as activeDb } from '@/data/repositories/dexie/db'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { SyncStateRow } from '@/domain/sync'
import type { SyncStatusSnapshot } from '@/domain/syncStatus'
import { readOutboxObserved } from './outboxWatch'

export const readSyncSnapshot = async (
  database: GymLabDB = activeDb,
): Promise<SyncStatusSnapshot> => {
  const [state, outbox] = await Promise.all([
    database.table('syncState').get('state') as Promise<SyncStateRow | undefined>,
    readOutboxObserved(database),
  ])
  return { ...(state ? { state } : {}), outbox }
}

// Base activa de este arranque (una sola vez al arrancar; cambiar de cuenta recarga).
export const activeSyncDb = (): GymLabDB => activeDb
