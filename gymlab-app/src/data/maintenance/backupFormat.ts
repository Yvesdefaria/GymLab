// Formato y validación del archivo de backup (07a D5): puro salvo el logger.
import { logger } from '@/lib/logger'
import type { MaintenancePort } from './port'
import { dexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'

export interface BackupFile {
  app: string
  version: number
  // Versión de schema con la que se exportó. Opcional en backups viejos.
  schemaVersion?: number
  exportedAt: string
  tables: Record<string, unknown[]>
}

// Valida que el JSON sea un backup de GymLab (app + tabla de tablas) antes de importar.
// Rechaza un backup de un schema futuro que esta app no puede entender.
export const parseBackup = (
  text: string,
  port: Pick<MaintenancePort, 'schemaVersion'> = dexieMaintenance,
): BackupFile | null => {
  try {
    const data = JSON.parse(text) as BackupFile
    if (data.app !== 'GymLab' || !data.tables || typeof data.tables !== 'object') return null
    if (typeof data.version !== 'number') return null
    if (
      typeof data.schemaVersion === 'number' &&
      typeof port.schemaVersion === 'number' &&
      data.schemaVersion > port.schemaVersion
    ) {
      logger.warn('backup', 'backup de un schema futuro', { schemaVersion: data.schemaVersion })
      return null
    }
    return data
  } catch (error) {
    logger.warn('backup', 'backup ilegible: JSON inválido', { error })
    return null
  }
}
