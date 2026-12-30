// F150 U3 (C5/§4.2): una restauración marcada no encola por hooks; este camino
// explícito compara la foto antes/después de las 21 identidades y encola altas,
// ediciones y tombstones con la época de restauración como clientUpdatedAt.
import { SYNC_TABLE_IDENTITIES, recordIdentity } from '@/domain/recordIdentity'
import {
  buildDeleteOutboxRow,
  buildTombstoneRow,
  buildUpsertOutboxRow,
  shouldSyncRow,
  tombstoneIdentityData,
  type SyncOutboxRow,
  type SyncTombstoneRow,
} from '@/domain/sync'
import type { MaintenanceTx } from '@/data/maintenance/port'

export type SyncRestoreSnapshot = Record<string, Map<string, Record<string, unknown>>>

const SNAPSHOT_TABLES = SYNC_TABLE_IDENTITIES

export const readSyncRestoreSnapshot = async (
  tx: MaintenanceTx,
): Promise<SyncRestoreSnapshot> => {
  const snapshot: SyncRestoreSnapshot = {}
  for (const { table } of SNAPSHOT_TABLES) {
    const map = new Map<string, Record<string, unknown>>()
    for (const row of await tx.table(table).toArray()) {
      if (!shouldSyncRow(table, row)) continue
      const key = recordIdentity(table, row)
      if (!key) continue
      map.set(key, row)
    }
    snapshot[table] = map
  }
  return snapshot
}

const normalizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalizeValue)
  if (value !== null && typeof value === 'object') {
    // Sin Blobs en tablas sincronizadas; un objeto plano con claves ordenadas basta.
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const item = (value as Record<string, unknown>)[key]
      if (item === undefined) continue
      out[key] = normalizeValue(item)
    }
    return out
  }
  return value
}

const rowsEqual = (a: Record<string, unknown>, b: Record<string, unknown>): boolean =>
  JSON.stringify(normalizeValue(a)) === JSON.stringify(normalizeValue(b))

const uidOf = (row: Record<string, unknown>): string | undefined =>
  typeof row.uid === 'string' && row.uid !== '' ? row.uid : undefined

const createWriter = async (tx: MaintenanceTx) => {
  const outboxTable = tx.table('syncOutbox')
  const tombstoneTable = tx.table('syncTombstones')
  const outboxByKey = new Map<string, SyncOutboxRow>()
  for (const row of (await outboxTable.toArray()) as unknown as SyncOutboxRow[]) {
    outboxByKey.set(`${row.tableName}\u0000${row.recordKey}`, row)
  }
  const stonesByKey = new Map<string, SyncTombstoneRow>()
  for (const row of (await tombstoneTable.toArray()) as unknown as SyncTombstoneRow[]) {
    stonesByKey.set(`${row.tableName}\u0000${row.recordKey}`, row)
  }

  return {
    upsert: async (
      tableName: string,
      recordKey: string,
      row: Record<string, unknown>,
      epoch: string,
    ): Promise<void> => {
      const key = `${tableName}\u0000${recordKey}`
      const existing = outboxByKey.get(key)
      const next = buildUpsertOutboxRow(existing, {
        tableName,
        recordKey,
        uid: uidOf(row),
        clientUpdatedAt: epoch,
      })
      await outboxTable.put(next as unknown as Record<string, unknown>)
      outboxByKey.set(key, next)
      if (stonesByKey.has(key)) {
        await tombstoneTable.delete([tableName, recordKey])
        stonesByKey.delete(key)
      }
    },
    remove: async (
      tableName: string,
      recordKey: string,
      row: Record<string, unknown>,
      epoch: string,
    ): Promise<void> => {
      const key = `${tableName}\u0000${recordKey}`
      const existingEntry = outboxByKey.get(key)
      const nextEntry = buildDeleteOutboxRow(existingEntry, {
        tableName,
        recordKey,
        uid: uidOf(row),
        deletedAt: epoch,
        clientUpdatedAt: epoch,
      })
      const existingStone = stonesByKey.get(key)
      const stone = buildTombstoneRow(existingStone, {
        tableName,
        recordKey,
        uid: uidOf(row),
        deletedAt: epoch,
        data: tombstoneIdentityData(tableName, row),
      })
      await tombstoneTable.put(stone as unknown as Record<string, unknown>)
      stonesByKey.set(key, stone)
      await outboxTable.put(nextEntry as unknown as Record<string, unknown>)
      outboxByKey.set(key, nextEntry)
    },
  }
}

export const enqueueRestoreSyncDiff = async (
  tx: MaintenanceTx,
  before: SyncRestoreSnapshot,
  after: SyncRestoreSnapshot,
  epoch: string,
  options: { replaceAll?: boolean } = {},
): Promise<void> => {
  // F150 T4f (S11): una fila viva manda sobre cualquier copia apartada con la misma
  // clave. Al reemplazar la base (sobrescribir) las copias apartadas y la cola de
  // filas ocultas ya no representan el estado restaurado y se limpian; al añadir
  // solo se limpian las copias de las claves que quedaron vivas con la copia.
  const stateTable = tx.table('syncState')
  const afterKeyOf = (table: string, key: string): string =>
    `parkedLocal:${encodeURIComponent(table)}:${encodeURIComponent(key)}`
  const pendingKeyOf = (table: string, key: string): string =>
    `pendingChild:${encodeURIComponent(table)}:${encodeURIComponent(key)}`
  const afterKeys = new Set<string>()
  if (!options.replaceAll) {
    for (const [table, map] of Object.entries(after)) {
      for (const key of map.keys()) afterKeys.add(afterKeyOf(table, key))
      for (const key of map.keys()) afterKeys.add(pendingKeyOf(table, key))
    }
  }
  for (const row of (await stateTable.toArray()) as Array<Record<string, unknown>>) {
    const key = typeof row.key === 'string' ? row.key : ''
    if (options.replaceAll) {
      if (
        key.startsWith('parkedLocal:') ||
        key.startsWith('pendingChild:') ||
        key.startsWith('detached:') ||
        key.startsWith('detachedWorkout:') ||
        key.startsWith('pullRetry:')
      ) {
        await stateTable.delete(key)
      }
    } else if (afterKeys.has(key)) {
      await stateTable.delete(key)
    }
  }
  if (options.replaceAll) {
    const outboxTable = tx.table('syncOutbox')
    const outboxRows = (await outboxTable.toArray()) as unknown as SyncOutboxRow[]
    for (const entry of outboxRows) {
      if (entry.status !== 'pending' && entry.status !== 'failed') continue
      if (entry.op !== 'upsert') continue
      const beforeRows = before[entry.tableName]
      const afterRows = after[entry.tableName]
      if (afterRows?.has(entry.recordKey) || beforeRows?.has(entry.recordKey)) continue
      if (entry.seq !== undefined) await outboxTable.delete(entry.seq)
    }
  }
  const writer = await createWriter(tx)
  for (const { table } of SNAPSHOT_TABLES) {
    const beforeRows = before[table] ?? new Map<string, Record<string, unknown>>()
    const afterRows = after[table] ?? new Map<string, Record<string, unknown>>()
    for (const [recordKey, row] of afterRows) {
      const previous = beforeRows.get(recordKey)
      if (previous && rowsEqual(previous, row)) continue
      await writer.upsert(table, recordKey, row, epoch)
    }
    for (const [recordKey, row] of beforeRows) {
      if (afterRows.has(recordKey)) continue
      await writer.remove(table, recordKey, row, epoch)
    }
  }
}
