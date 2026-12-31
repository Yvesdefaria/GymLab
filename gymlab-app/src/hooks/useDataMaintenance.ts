// Puente UI → datos para la sección Datos de Ajustes (Fase 160 Ola 2, S4): expone las
// operaciones de copia/restauración/CSV y copias previas sin que la UI importe data/.
import { canAddBackup, restoreBackup, type RestoreResult } from '@/data/maintenance/restore'
import { exportBackup } from '@/data/maintenance/exportBackup'
import { downloadBackup } from '@/data/maintenance/delivery'
import { parseBackup } from '@/data/maintenance/backupFormat'
import { importParsedWorkouts } from '@/data/importWorkouts'
import { prepareCsvImport } from '@/data/importCsv'
import { runUserDataWrite } from '@/data/readOnlyGuard'
import {
  deleteRestoreCopy,
  latestLinkCopyMeta,
  latestRestoreOnlyCopyMeta,
  latestSnapshotMeta,
  loadRestoreCopyBackupFile,
  loadSnapshotBackupFile,
} from '@/data/maintenance/snapshot'

export type { BackupFile } from '@/data/maintenance/backupFormat'
export type { RestoreMode } from '@/data/maintenance/restore'

export const useDataMaintenance = () => ({
  canAddBackup,
  restoreBackup: (mode: Parameters<typeof restoreBackup>[0], backup: Parameters<typeof restoreBackup>[1]) =>
    runUserDataWrite<RestoreResult>({ status: 'blocked' }, () => restoreBackup(mode, backup)),
  exportBackup,
  downloadBackup,
  parseBackup,
  importParsedWorkouts: (parsed: Parameters<typeof importParsedWorkouts>[0]) =>
    runUserDataWrite(
      { imported: 0, duplicates: 0 },
      () => importParsedWorkouts(parsed),
    ),
  prepareCsvImport,
  latestRestoreCopyMeta: latestRestoreOnlyCopyMeta,
  latestLinkCopyMeta,
  latestSnapshotMeta,
  loadRestoreCopyBackupFile: loadRestoreCopyBackupFile,
  loadLinkCopyBackupFile: loadRestoreCopyBackupFile,
  loadSnapshotBackupFile,
  deleteLinkCopy: deleteRestoreCopy,
})
