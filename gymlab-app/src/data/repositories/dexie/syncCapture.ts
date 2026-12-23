// F150 U3: middleware de captura de escrituras hacia la outbox local (una entrada por
// registro, tombstone al borrar, misma transacción con abort atómico). Se carga de forma
// diferida solo en bases de cuenta con la UI de cuentas encendida.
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
}

const writeDelete = async (
  idb: IDBTransaction,
  tableName: string,
  row: Record<string, unknown>,
): Promise<void> => {
  if (!shouldSyncRow(tableName, row)) return
  const recordKey = recordIdentity(tableName, row)
  if (!recordKey) return
  const deletedAt = new Date().toISOString()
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
  await rawRequest(outbox.put(entry))
  await rawRequest(idb.objectStore('syncTombstones').put(stone))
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
          names.push('syncOutbox', 'syncTombstones')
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
                for (const old of oldRows) {
                  if (old) await writeDelete(idb, tableName, old)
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
