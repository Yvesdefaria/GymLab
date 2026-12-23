// Puerto de mantenimiento (07a D2/D10): las orquestaciones de copia, restauración,
// reset y snapshot acceden a Dexie a través de esta interfaz pequeña en vez del
// singleton. La implementación Dexie vive en repositories/dexie/maintenanceDexie.
import type { TableName } from '@/domain/tableRegistry'
import type { SyncStateTableName } from '@/domain/sync'

export type RawRow = Record<string, unknown>

// F150 U3: la restauración explícita encola el diff en las tablas de sync.
export type MaintenanceTableName = TableName | SyncStateTableName

export interface MaintenanceTable {
  toArray(): Promise<RawRow[]>
  get(key: unknown): Promise<RawRow | undefined>
  put(row: RawRow): Promise<unknown>
  update(key: unknown, changes: Record<string, unknown>): Promise<number>
  bulkAdd(rows: RawRow[]): Promise<unknown>
  bulkPut(rows: RawRow[]): Promise<unknown>
  bulkDelete(keys: unknown[]): Promise<void>
  delete(key: unknown): Promise<void>
  clear(): Promise<void>
  count(): Promise<number>
}

export interface MaintenanceTx {
  table(name: MaintenanceTableName): MaintenanceTable
}

export interface MaintenancePort {
  readonly tables: readonly MaintenanceTableName[]
  // Nombre de la base IndexedDB: decide si la captura de sync está activa.
  readonly dbName?: string
  readonly schemaVersion: number
  read<T>(
    tables: readonly MaintenanceTableName[],
    scope: (tx: MaintenanceTx) => Promise<T>,
  ): Promise<T>
  write<T>(
    tables: readonly MaintenanceTableName[],
    scope: (tx: MaintenanceTx) => Promise<T>,
    options?: { restore?: boolean },
  ): Promise<T>
}
