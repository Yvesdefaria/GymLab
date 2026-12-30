// F150 U3: middleware de captura de escrituras hacia la outbox local (una entrada por
// registro, tombstone al borrar, misma transacción con abort atómico). Se carga de forma
// diferida solo en bases de cuenta con la UI de cuentas encendida.
// F150 T4b (S9 D1/D2): marca los hijos borrados en cascada con el padre (bandera
// `deletedByParent` y contenido local para poder devolverlos) y separa ese caso
// del borrado explícito de un hijo.
import type { DBCore, DBCoreMutateRequest, DBCoreTable, Middleware } from 'dexie'
import type { GymLabDB } from './schema'
import { recordIdentity } from '@/domain/recordIdentity'
import {
  SYNC_CAPTURE_TABLES,
  buildDeleteOutboxRow,
  buildTombstoneRow,
  buildUpsertOutboxRow,
  shouldSyncRow,
  tombstoneIdentityData,
  type SyncOutboxRow,
} from '@/domain/sync'
import { originKeyOf } from '@/domain/syncOrigin'
import { syncCaptureEnabled } from '@/data/sync/gate'
import { isSyncSuppressed } from './syncMarks'

const captureTables = new Set<string>(SYNC_CAPTURE_TABLES)
const installed = new WeakSet<object>()

const normalize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalize)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const item = (value as Record<string, unknown>)[key]
      if (item === undefined) continue
      out[key] = normalize(item)
    }
    return out
  }
  return value
}

const withoutUpdatedAt = (row: Record<string, unknown>): Record<string, unknown> => {
  const { updatedAt: _updatedAt, ...rest } = row
  return rest
}

const sameContent = (a: Record<string, unknown>, b: Record<string, unknown>): boolean =>
  JSON.stringify(normalize(withoutUpdatedAt(a))) ===
  JSON.stringify(normalize(withoutUpdatedAt(b)))

const rawRequest = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const cloneRow = (row: Record<string, unknown>): Record<string, unknown> =>
  JSON.parse(JSON.stringify(row)) as Record<string, unknown>

const clearOriginMarker = async (
  idb: IDBTransaction,
  tableName: string,
  row: Record<string, unknown>,
): Promise<void> => {
  const key = recordIdentity(tableName, row)
  if (!key) return
  const store = idb.objectStore('syncState')
  if (!store) return
  await rawRequest(store.delete(originKeyOf(tableName, key)))
}

const writeUpsert = async (
  idb: IDBTransaction,
  tableName: string,
  row: Record<string, unknown>,
): Promise<void> => {
  if (!shouldSyncRow(tableName, row)) return
  const recordKey = recordIdentity(tableName, row)
  if (!recordKey) return
  const outbox = idb.objectStore('syncOutbox')
  const existing = (await rawRequest(
    outbox.index('[tableName+recordKey]').get([tableName, recordKey]),
  )) as SyncOutboxRow | undefined
  const entry = buildUpsertOutboxRow(existing, {
    tableName,
    recordKey,
    uid: typeof row.uid === 'string' ? row.uid : undefined,
    clientUpdatedAt:
      typeof row.updatedAt === 'string' ? row.updatedAt : new Date().toISOString(),
  })
  await rawRequest(outbox.put(entry))
  await rawRequest(idb.objectStore('syncTombstones').delete([tableName, recordKey]))
  await clearOriginMarker(idb, tableName, row)
}

const writeDelete = async (
  idb: IDBTransaction,
  tableName: string,
  row: Record<string, unknown>,
  deletedAt = new Date().toISOString(),
): Promise<{ key: string; deletedAt: string } | null> => {
  if (!shouldSyncRow(tableName, row)) return null
  const recordKey = recordIdentity(tableName, row)
  if (!recordKey) return null
  const outbox = idb.objectStore('syncOutbox')
  const existing = (await rawRequest(
    outbox.index('[tableName+recordKey]').get([tableName, recordKey]),
  )) as SyncOutboxRow | undefined
  const entry = buildDeleteOutboxRow(existing, {
    tableName,
    recordKey,
    uid: typeof row.uid === 'string' ? row.uid : undefined,
    deletedAt,
    clientUpdatedAt: deletedAt,
  })
  const stone = buildTombstoneRow(undefined, {
    tableName,
    recordKey,
    uid: typeof row.uid === 'string' ? row.uid : undefined,
    deletedAt,
    data: tombstoneIdentityData(tableName, row),
  })
  if (typeof row.id === 'number') stone.localId = row.id
  await rawRequest(outbox.put(entry))
  await rawRequest(idb.objectStore('syncTombstones').put(stone))
  await clearOriginMarker(idb, tableName, row)
  return { key: recordKey, deletedAt }
}

interface TxDeleteEntry {
  tableName: string
  row: Record<string, unknown>
  key: string
  deletedAt: string
  cascade?: boolean
  parentTable?: string
  parentRecordKey?: string
}

const txDeletes = new WeakMap<IDBTransaction, TxDeleteEntry[]>()

const entriesOf = (idb: IDBTransaction): TxDeleteEntry[] => {
  let list = txDeletes.get(idb)
  if (!list) {
    list = []
    txDeletes.set(idb, list)
  }
  return list
}

const markCascadeEntry = async (
  idb: IDBTransaction,
  entry: TxDeleteEntry,
  parentTable: string,
  parentRecordKey: string,
  deletedAt: string,
): Promise<void> => {
  if (entry.cascade) return
  entry.cascade = true
  entry.parentTable = parentTable
  entry.parentRecordKey = parentRecordKey
  entry.deletedAt = deletedAt
  const { tableName, key, row } = entry
  const tombStore = idb.objectStore('syncTombstones')
  const tomb = (await rawRequest(tombStore.get([tableName, key]))) as
    | Record<string, unknown>
    | undefined
  if (tomb) {
    const data = {
      ...((tomb.data as Record<string, unknown> | undefined) ?? {}),
      deletedByParent: true,
    }
    const next: Record<string, unknown> = {
      ...tomb,
      deletedAt,
      data,
      cascadeDeleted: true,
      content: cloneRow(row),
      parentTable,
      parentRecordKey,
    }
    if (typeof row.id === 'number') next.localId = row.id
    await rawRequest(tombStore.put(next))
  }
  const outbox = idb.objectStore('syncOutbox')
  const outboxEntry = (await rawRequest(
    outbox.index('[tableName+recordKey]').get([tableName, key]),
  )) as SyncOutboxRow | undefined
  if (outboxEntry) {
    await rawRequest(
      outbox.put({
        ...outboxEntry,
        deletedAt,
        clientUpdatedAt: deletedAt,
      }),
    )
  }
}

const directChildren = (
  entries: TxDeleteEntry[],
  parentTable: string,
  parentRow: Record<string, unknown>,
): Array<{ entry: TxDeleteEntry; parentRecordKey: string }> => {
  const parentId = parentRow.id
  if (parentTable === 'workouts') {
    return entries
      .filter(
        (entry) =>
          (entry.tableName === 'workoutSets' || entry.tableName === 'sessionJournals') &&
          entry.row.workoutId === parentId,
      )
      .map((entry) => ({ entry, parentRecordKey: recordIdentity('workouts', parentRow) ?? '' }))
  }
  if (parentTable === 'routines') {
    const parentKey = recordIdentity('routines', parentRow) ?? ''
    const result: Array<{ entry: TxDeleteEntry; parentRecordKey: string }> = []
    for (const entry of entries) {
      if (entry.tableName === 'routineDays' && entry.row.routineId === parentId) {
        result.push({ entry, parentRecordKey: parentKey })
      } else if (entry.tableName === 'activeProgram' && entry.row.routineId === parentId) {
        result.push({ entry, parentRecordKey: parentKey })
      }
    }
    return result
  }
  if (parentTable === 'routineDays') {
    const parentKey = recordIdentity('routineDays', parentRow) ?? ''
    return entries
      .filter((entry) => entry.tableName === 'routineItems' && entry.row.routineDayId === parentId)
      .map((entry) => ({ entry, parentRecordKey: parentKey }))
  }
  return []
}

const markDescendants = async (
  idb: IDBTransaction,
  entries: TxDeleteEntry[],
  parentTable: string,
  parentRow: Record<string, unknown>,
  deletedAt: string,
): Promise<void> => {
  const children = directChildren(entries, parentTable, parentRow)
  for (const { entry, parentRecordKey } of children) {
    if (entry.cascade) continue
    await markCascadeEntry(idb, entry, parentTable, parentRecordKey, deletedAt)
    await markDescendants(idb, entries, entry.tableName, entry.row, deletedAt)
  }
  // Un ítem bajo una rutina borrada cuelga de su día (aunque el día se haya marcado
  // recién); se marca por la relación del día si el día está en la transacción.
  if (parentTable === 'routines') {
    const dayEntries = entries.filter(
      (entry) => entry.tableName === 'routineDays' && entry.row.routineId === parentRow.id,
    )
    const dayIds = new Set(dayEntries.map((entry) => entry.row.id))
    for (const entry of entries) {
      if (entry.tableName !== 'routineItems' || entry.cascade) continue
      if (!dayIds.has(entry.row.routineDayId)) continue
      const day = dayEntries.find((candidate) => candidate.row.id === entry.row.routineDayId)
      if (!day) continue
      const dayKey = recordIdentity('routineDays', day.row)
      if (!dayKey) continue
      await markCascadeEntry(idb, entry, 'routineDays', dayKey, deletedAt)
    }
  }
}

const findDeletedParent = (
  entries: TxDeleteEntry[],
  tableName: string,
  row: Record<string, unknown>,
): { parentTable: string; parentRecordKey: string; deletedAt: string } | null => {
  if (tableName === 'workoutSets' || tableName === 'sessionJournals') {
    const parent = entries.find(
      (entry) => entry.tableName === 'workouts' && entry.row.id === row.workoutId,
    )
    if (!parent) return null
    const key = recordIdentity('workouts', parent.row)
    return key ? { parentTable: 'workouts', parentRecordKey: key, deletedAt: parent.deletedAt } : null
  }
  if (tableName === 'routineDays') {
    const parent = entries.find(
      (entry) => entry.tableName === 'routines' && entry.row.id === row.routineId,
    )
    if (!parent) return null
    const key = recordIdentity('routines', parent.row)
    return key ? { parentTable: 'routines', parentRecordKey: key, deletedAt: parent.deletedAt } : null
  }
  if (tableName === 'routineItems') {
    const day = entries.find(
      (entry) =>
        entry.tableName === 'routineDays' && entry.row.id === row.routineDayId,
    )
    if (!day) return null
    const dayKey = recordIdentity('routineDays', day.row)
    return dayKey
      ? { parentTable: 'routineDays', parentRecordKey: dayKey, deletedAt: day.deletedAt }
      : null
  }
  if (tableName === 'activeProgram') {
    const parent = entries.find(
      (entry) => entry.tableName === 'routines' && entry.row.id === row.routineId,
    )
    if (!parent) return null
    const key = recordIdentity('routines', parent.row)
    return key ? { parentTable: 'routines', parentRecordKey: key, deletedAt: parent.deletedAt } : null
  }
  return null
}

export const installSyncCapture = (db: GymLabDB): void => {
  if (installed.has(db)) return
  installed.add(db)

  const syncMiddleware: Middleware<DBCore> = {
    stack: 'dbcore',
    name: 'SyncCapture',
    create: (downlevelDatabase) => ({
      ...downlevelDatabase,
      transaction: ((storeNames, mode, options) => {
        const names = [...storeNames]
        if (
          mode === 'readwrite' &&
          syncCaptureEnabled(db.name) &&
          names.some((name) => captureTables.has(name)) &&
          !names.includes('syncOutbox')
        ) {
          names.push('syncOutbox', 'syncTombstones', 'syncState')
        }
        return downlevelDatabase.transaction(names, mode, options)
      }) as DBCore['transaction'],
      table: (tableName: string): DBCoreTable => {
        const downTable = downlevelDatabase.table(tableName)
        if (!captureTables.has(tableName)) return downTable
        return {
          ...downTable,
          mutate: async (req: DBCoreMutateRequest) => {
            const idb = req.trans as unknown as IDBTransaction
            if (!idb || !syncCaptureEnabled(db.name) || isSyncSuppressed(idb)) {
              return downTable.mutate(req)
            }
            let oldRows: Array<Record<string, unknown> | undefined> = []
            if (req.type === 'delete') {
              const found = req.keys.length
                ? await downTable.getMany({ trans: req.trans, keys: req.keys })
                : []
              oldRows = found.map((row) =>
                row && typeof row === 'object' ? (row as Record<string, unknown>) : undefined,
              )
            } else if (req.type === 'deleteRange') {
              const { result } = await downTable.query({
                trans: req.trans,
                query: { index: downTable.schema.primaryKey, range: req.range },
                values: true,
                limit: 0x7fffffff,
              })
              oldRows = result
                .filter((row) => row && typeof row === 'object')
                .map((row) => row as Record<string, unknown>)
            } else if (req.type === 'put') {
              const pk = downTable.schema.primaryKey
              for (const value of req.values) {
                const key = pk.extractKey ? pk.extractKey(value) : undefined
                if (key === undefined || key === null) {
                  oldRows.push(undefined)
                  continue
                }
                const old = await downTable.get({ trans: req.trans, key })
                oldRows.push(
                  old && typeof old === 'object' ? (old as Record<string, unknown>) : undefined,
                )
              }
            }

            const result = await downTable.mutate(req)
            try {
              if (req.type === 'add' || req.type === 'put') {
                for (const [index, value] of req.values.entries()) {
                  if (!value || typeof value !== 'object') continue
                  const row = value as Record<string, unknown>
                  const old = req.type === 'put' ? oldRows[index] : undefined
                  if (old && sameContent(old, row)) continue
                  if (old) {
                    const oldKey = recordIdentity(tableName, old)
                    const newKey = recordIdentity(tableName, row)
                    if (oldKey && oldKey !== newKey) await writeDelete(idb, tableName, old)
                  }
                  await writeUpsert(idb, tableName, row)
                }
              } else {
                const entries = entriesOf(idb)
                for (const old of oldRows) {
                  if (!old) continue
                  const written = await writeDelete(idb, tableName, old)
                  if (!written) continue
                  const entry: TxDeleteEntry = {
                    tableName,
                    row: old,
                    key: written.key,
                    deletedAt: written.deletedAt,
                  }
                  entries.push(entry)
                  const deletedParent = findDeletedParent(entries, tableName, old)
                  if (deletedParent) {
                    await markCascadeEntry(
                      idb,
                      entry,
                      deletedParent.parentTable,
                      deletedParent.parentRecordKey,
                      deletedParent.deletedAt,
                    )
                  }
                  await markDescendants(idb, entries, tableName, old, entry.deletedAt)
                }
              }
            } catch (error) {
              try {
                idb.abort()
              } catch {
                // transacción ya inactiva: se propaga el error original.
              }
              throw error
            }
            return result
          },
        }
      },
    }),
  }
  db.use(syncMiddleware)
}
