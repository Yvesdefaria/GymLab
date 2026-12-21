// Puente UI → datos para la sección Datos de Ajustes (Fase 160 Ola 2, S4): expone las
// operaciones de copia/restauración/CSV y copias previas sin que la UI importe data/.
import { canAddBackup, restoreBackup } from '@/data/maintenance/restore'
import { exportBackup } from '@/data/maintenance/exportBackup'
import { downloadBackup } from '@/data/maintenance/delivery'
import { parseBackup } from '@/data/maintenance/backupFormat'
import { importParsedWorkouts } from '@/data/importWorkouts'
import { prepareCsvImport } from '@/data/importCsv'
import {
  latestRestoreCopyMeta,
  latestSnapshotMeta,
  loadRestoreCopyBackupFile,
  loadSnapshotBackupFile,
} from '@/data/maintenance/snapshot'

export type { BackupFile } from '@/data/maintenance/backupFormat'
export type { RestoreMode } from '@/data/maintenance/restore'

export const useDataMaintenance = () => ({
  canAddBackup,
  restoreBackup,
  exportBackup,
  downloadBackup,
  parseBackup,
  importParsedWorkouts,
  prepareCsvImport,
  latestRestoreCopyMeta,
  latestSnapshotMeta,
  loadRestoreCopyBackupFile,
  loadSnapshotBackupFile,
})
