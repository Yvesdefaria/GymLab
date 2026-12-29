// Implementación Dexie del puerto de mantenimiento: centraliza las transacciones de
// mantenimiento y encapsula `markRestoreTransaction` (07a D5/D10).
import type Dexie from 'dexie'
import { db } from './db'
import { markRestoreTransaction } from './syncHooks'
import { beginRestoreActivity, endRestoreActivity } from './syncMarks'
import type {
  MaintenancePort,
  MaintenanceTable,
  MaintenanceTableName,
  MaintenanceTx,
  RawRow,
} from '@/data/maintenance/port'

const wrapTable = (table: {
  toArray: () => Promise<unknown[]>
  get: (key: never) => Promise<unknown>
  put: (row: never) => Promise<unknown>
  update: (key: never, changes: never) => Promise<number>
  bulkAdd: (rows: never) => Promise<unknown>
  bulkPut: (rows: never) => Promise<unknown>
  bulkDelete: (keys: never) => Promise<void>
  delete: (key: never) => Promise<void>
  clear: () => Promise<void>
  count: () => Promise<number>
}): MaintenanceTable => ({
  toArray: async () => (await table.toArray()) as RawRow[],
  get: async (key) => (await table.get(key as never)) as RawRow | undefined,
  put: (row) => table.put(row as never),
  update: (key, changes) => table.update(key as never, changes as never),
  bulkAdd: (rows) => table.bulkAdd(rows as never),
  bulkPut: (rows) => table.bulkPut(rows as never),
  bulkDelete: (keys) => table.bulkDelete(keys as never),
  delete: (key) => table.delete(key as never),
  clear: () => table.clear(),
  count: () => table.count(),
})

const txOf = (tx: { table: (name: string) => Parameters<typeof wrapTable>[0] }): MaintenanceTx => ({
  table: (name: MaintenanceTableName) => wrapTable(tx.table(name)),
})

export const createDexieMaintenance = (database: Dexie): MaintenancePort => ({
  get tables() {
    return database.tables.map((table) => table.name as MaintenanceTableName)
  },
  get dbName() {
    return database.name
  },
  get schemaVersion() {
    return database.verno
  },
  read: (tables, scope) =>
    database.transaction('r', [...tables], (tx) => scope(txOf(tx))),
  write: (tables, scope, options) => {
    const restoring = options?.restore === true
    if (restoring) beginRestoreActivity()
    const run = database.transaction('rw', [...tables], async (tx) => {
      if (restoring) markRestoreTransaction(tx)
      return scope(txOf(tx))
    })
    return restoring ? run.finally(() => endRestoreActivity()) : run
  },
})

// Implementación por defecto sobre la base activa de la app.
export const dexieMaintenance: MaintenancePort = createDexieMaintenance(db)
