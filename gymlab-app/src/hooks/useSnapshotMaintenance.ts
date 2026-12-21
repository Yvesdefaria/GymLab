// Puente UI → datos para descargar copias previas (Fase 160 Ola 2, S4): la fila
// presentacional de Ajustes › Datos no importa data/migrationSnapshot directamente.
import { loadSnapshotBackupFile, snapshotToBackupFile } from '@/data/maintenance/snapshot'

export type { BackupFile } from '@/data/maintenance/backupFormat'
export type { MigrationSnapshot, SnapshotMeta } from '@/data/maintenance/snapshot'

export const useSnapshotMaintenance = () => ({
  loadSnapshotBackupFile,
  snapshotToBackupFile,
})
