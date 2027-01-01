// F150 T4b (S9 D3): origen persistente de las filas aplicadas desde remoto.
// Logros y avisos deciden por el origen de la fila (marca en `syncState`) y no
// por saltarse una evaluación. Una edición local mueve `updatedAt` y deja de
// coincidir con la marca, así que la fila vuelve a ser local sin tocar nada acá.
import { db } from '@/data/repositories/dexie/db'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { ORIGIN_PREFIX, originKeyOf } from '@/domain/syncOrigin'
import { syncTimestampsEqual } from '@/domain/syncTimestamps'

export { ORIGIN_PREFIX, originKeyOf }

// Marca la fila como aplicada por la bajada con su `updatedAt` efectivo.
export const markRemoteOriginInTx = async (
  tx: { table: (name: string) => { put: (row: unknown) => Promise<unknown> } },
  table: string,
  recordKey: string,
  updatedAt: string,
): Promise<void> => {
  await tx.table('syncState').put({
    key: originKeyOf(table, recordKey),
    remoteUpdatedAt: updatedAt,
  })
}

export const loadRemoteOriginMap = async (
  database: Pick<GymLabDB, 'table'> = db,
): Promise<Map<string, string>> => {
  const rows = (await database.table('syncState').toArray()) as Array<{
    key?: unknown
    remoteUpdatedAt?: unknown
  }>
  const map = new Map<string, string>()
  for (const row of rows) {
    if (
      typeof row.key === 'string' &&
      row.key.startsWith(ORIGIN_PREFIX) &&
      typeof row.remoteUpdatedAt === 'string'
    ) {
      map.set(row.key.slice(ORIGIN_PREFIX.length), row.remoteUpdatedAt)
    }
  }
  return map
}

// Una fila es remota si su marca existe y coincide con su `updatedAt` guardado.
export const isRemoteOriginated = (
  origins: Map<string, string>,
  table: string,
  recordKey: string | undefined,
  updatedAt: unknown,
): boolean => {
  if (!recordKey) return false
  const encoded = `${encodeURIComponent(table)}:${encodeURIComponent(recordKey)}`
  const marker = origins.get(encoded)
  if (marker === undefined) return false
  // Sin updatedAt en el snapshot (fila vieja): la marca manda; si hay timestamp,
  // una edición local lo movió y la fila ya es local. La comparación es por instante
  // (misma hora con distinta escritura = misma fila remota).
  return typeof updatedAt !== 'string' || syncTimestampsEqual(marker, updatedAt)
}

export const filterLocalOriginated = <T>(
  origins: Map<string, string>,
  table: string,
  rows: readonly T[],
  keyOf: (row: T) => string | undefined,
  updatedAtOf: (row: T) => unknown,
): T[] => {
  if (origins.size === 0) return [...rows]
  return rows.filter(
    (row) => !isRemoteOriginated(origins, table, keyOf(row), updatedAtOf(row)),
  )
}
