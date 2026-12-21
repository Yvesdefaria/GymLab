// Exportación completa de la base (07a D5): todas las tablas del registro único en
// una sola transacción de lectura para que la copia no mezcle instantes entre tablas.
import { ALL_TABLES } from '@/domain/tableRegistry'
import { dexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import type { BackupFile } from './backupFormat'
import type { MaintenancePort } from './port'

export const exportBackup = async (
  port: MaintenancePort = dexieMaintenance,
): Promise<BackupFile> => {
  const tables: Record<string, unknown[]> = {}
  await port.read(ALL_TABLES, async (tx) => {
    for (const name of ALL_TABLES) {
      tables[name] = await tx.table(name).toArray()
    }
  })
  return {
    app: 'GymLab',
    version: 1,
    schemaVersion: port.schemaVersion,
    exportedAt: new Date().toISOString(),
    tables,
  }
}
