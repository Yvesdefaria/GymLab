// Puerto de mantenimiento (07a D2/D10): las orquestaciones de copia, restauración,
// reset y snapshot acceden a Dexie a través de esta interfaz pequeña en vez del
// singleton. La implementación Dexie vive en repositories/dexie/maintenanceDexie.
import type { TableName } from '@/domain/tableRegistry'

export type RawRow = Record<string, unknown>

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
  table(name: TableName): MaintenanceTable
}

export interface MaintenancePort {
  readonly tables: readonly TableName[]
  readonly schemaVersion: number
  read<T>(tables: readonly TableName[], scope: (tx: MaintenanceTx) => Promise<T>): Promise<T>
  write<T>(
    tables: readonly TableName[],
    scope: (tx: MaintenanceTx) => Promise<T>,
    options?: { restore?: boolean },
  ): Promise<T>
}
