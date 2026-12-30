// F150 U3/T4d (S10): captura de escrituras hacia la outbox local (una entrada por
// registro, tombstone al borrar, misma transacción con abort atómico). Los
// borrados de hijos derivados del borrado de su padre en la misma transacción no
// se suben: se reconoce el padre borrado en cualquier orden, se revierte el
// borrado del hijo y se guarda aparte con su contenido y su hora.
import type { DBCore, DBCoreMutateRequest, DBCoreTable, Middleware } from 'dexie'
import type { GymLabDB } from './schema'
import { recordIdentity } from '@/domain/recordIdentity'
import {
  SYNC_CAPTURE_TABLES,
  buildDeleteOutboxRow,
  buildTombstoneRow,
  buildUpsertOutboxRow,
  parkedLocalKey,
  shouldSyncRow,
  tombstoneIdentityData,
  type SyncOutboxRow,
  type SyncParkedLocal,
  type SyncStateRow,
  type SyncTombstoneRow,
} from '@/domain/sync'
import { originKeyOf } from '@/domain/syncOrigin'
import { syncCaptureEnabled } from '@/data/sync/gate'
import { isSyncSuppressed } from './syncMarks'

const captureTables = new Set<string>(SYNC_CAPTURE_TABLES)
const installed = new WeakSet<object>()
const PARENT_CONTENT_TABLES = new Set(['workouts', 'routines', 'routineDays'])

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

interface OriginalDeleteState {
  outbox?: SyncOutboxRow
  tombstone?: SyncTombstoneRow
}

const writeDelete = async (
  idb: IDBTransaction,
  tableName: string,
  row: Record<string, unknown>,
  deletedAt = new Date().toISOString(),
): Promise<
  | ({ key: string; deletedAt: string; original: OriginalDeleteState } & Record<string, unknown>)
  | null
> => {
  if (!shouldSyncRow(tableName, row)) return null
  const recordKey = recordIdentity(tableName, row)
  if (!recordKey) return null
  const outbox = idb.objectStore('syncOutbox')
  const originalOutbox = (await rawRequest(
    outbox.index('[tableName+recordKey]').get([tableName, recordKey]),
  )) as SyncOutboxRow | undefined
  const tombstones = idb.objectStore('syncTombstones')
  const originalTombstone = (await rawRequest(
    tombstones.get([tableName, recordKey]),
  )) as SyncTombstoneRow | undefined
  const entry = buildDeleteOutboxRow(originalOutbox, {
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
  if (PARENT_CONTENT_TABLES.has(tableName)) stone.content = cloneRow(row)
  await rawRequest(outbox.put(entry))
  await rawRequest(tombstones.put(stone))
  await clearOriginMarker(idb, tableName, row)
  return {
    key: recordKey,
    deletedAt,
    original: {
      ...(originalOutbox ? { outbox: originalOutbox } : {}),
      ...(originalTombstone ? { tombstone: originalTombstone } : {}),
    },
  }
}

interface TxDeleteEntry {
  tableName: string
  row: Record<string, unknown>
  key: string
  deletedAt: string
  original: OriginalDeleteState
  derived?: boolean
}

const txDeletes = new WeakMap<IDBTransaction, TxDeleteEntry[]>()
const txTouchedIds = new WeakMap<IDBTransaction, Set<string>>()

const touchedIdsOf = (idb: IDBTransaction): Set<string> => {
  let set = txTouchedIds.get(idb)
  if (!set) {
    set = new Set()
    txTouchedIds.set(idb, set)
  }
  return set
}

const entriesOf = (idb: IDBTransaction): TxDeleteEntry[] => {
  let list = txDeletes.get(idb)
  if (!list) {
    list = []
    txDeletes.set(idb, list)
  }
  return list
}

const parentEntryOf = (
  entries: TxDeleteEntry[],
  entry: TxDeleteEntry,
): TxDeleteEntry | undefined => {
  const row = entry.row
  switch (entry.tableName) {
    case 'workoutSets':
    case 'sessionJournals':
      return entries.find((e) => e.tableName === 'workouts' && e.row.id === row.workoutId)
    case 'routineDays':
      return entries.find((e) => e.tableName === 'routines' && e.row.id === row.routineId)
    case 'routineItems':
      return entries.find((e) => e.tableName === 'routineDays' && e.row.id === row.routineDayId)
    case 'activeProgram':
      return entries.find((e) => e.tableName === 'routines' && e.row.id === row.routineId)
    default:
      return undefined
  }
}

const revertAndPark = async (
  idb: IDBTransaction,
  entry: TxDeleteEntry,
  parent: TxDeleteEntry,
): Promise<void> => {
  if (entry.derived) return
  entry.derived = true
  const outbox = idb.objectStore('syncOutbox')
  const current = (await rawRequest(
    outbox.index('[tableName+recordKey]').get([entry.tableName, entry.key]),
  )) as SyncOutboxRow | undefined
  if (entry.original.outbox) {
    await rawRequest(outbox.put(entry.original.outbox))
  } else if (current && typeof current.seq === 'number') {
    await rawRequest(outbox.delete(current.seq))
  }
  const tombstones = idb.objectStore('syncTombstones')
  if (entry.original.tombstone) {
    await rawRequest(tombstones.put(entry.original.tombstone))
  } else {
    await rawRequest(tombstones.delete([entry.tableName, entry.key]))
  }
  const parentKey = recordIdentity(parent.tableName, parent.row)
  const parked: SyncParkedLocal = {
    tableName: entry.tableName,
    recordKey: entry.key,
    ...(typeof entry.row.uid === 'string' ? { uid: entry.row.uid } : {}),
    updatedAt:
      typeof entry.row.updatedAt === 'string' ? entry.row.updatedAt : entry.deletedAt,
    row: cloneRow(entry.row),
    ...(parentKey ? { parentTable: parent.tableName, parentRecordKey: parentKey } : {}),
  }
  const state: SyncStateRow = {
    key: parkedLocalKey(entry.tableName, entry.key),
    parkedLocal: parked,
  }
  await rawRequest(idb.objectStore('syncState').put(state))
}

const underTouchedLiveParent = (
  idb: IDBTransaction,
  entries: TxDeleteEntry[],
  entry: TxDeleteEntry,
): boolean => {
  const touched = touchedIdsOf(idb)
  const row = entry.row
  if (entry.tableName === 'routineDays') {
    return touched.has(`routines:${String(row.routineId)}`)
  }
  if (entry.tableName === 'workoutSets' || entry.tableName === 'sessionJournals') {
    return touched.has(`workouts:${String(row.workoutId)}`)
  }
  if (entry.tableName === 'routineItems') {
    if (touched.has(`routineDays:${String(row.routineDayId)}`)) return true
    const day = entries.find(
      (candidate) => candidate.tableName === 'routineDays' && candidate.row.id === row.routineDayId,
    )
    return Boolean(day && touched.has(`routines:${String(day.row.routineId)}`))
  }
  if (entry.tableName === 'activeProgram') {
    return touched.has(`routines:${String(row.routineId)}`)
  }
  return false
}

const markDerivedDeletes = async (idb: IDBTransaction, entries: TxDeleteEntry[]): Promise<void> => {
  let changed = true
  while (changed) {
    changed = false
    for (const entry of entries) {
      if (entry.derived) continue
      const parent = parentEntryOf(entries, entry)
      if (!parent) continue
      if (underTouchedLiveParent(idb, entries, entry)) continue
      await revertAndPark(idb, entry, parent)
      changed = true
    }
  }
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
                  if (old) {
                    const touched = touchedIdsOf(idb)
                    if (typeof old.id === 'number') touched.add(`${tableName}:${old.id}`)
                    if (typeof row.id === 'number') touched.add(`${tableName}:${row.id}`)
                  }
                  if (old && sameContent(old, row)) continue
                  if (old) {
                    const oldKey = recordIdentity(tableName, old)
                    const newKey = recordIdentity(tableName, row)
                    if (oldKey && oldKey !== newKey) await writeDelete(idb, tableName, old)
                  }
                  await writeUpsert(idb, tableName, row)
                  const newKey = recordIdentity(tableName, row)
                  if (newKey) {
                    await rawRequest(
                      idb.objectStore('syncState').delete(parkedLocalKey(tableName, newKey)),
                    )
                  }
                }
              } else {
                const entries = entriesOf(idb)
                for (const old of oldRows) {
                  if (!old) continue
                  const written = await writeDelete(idb, tableName, old)
                  if (!written) continue
                  entries.push({
                    tableName,
                    row: old,
                    key: written.key,
                    deletedAt: written.deletedAt,
                    original: written.original,
                  })
                }
                await markDerivedDeletes(idb, entries)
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
