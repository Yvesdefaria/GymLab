// F150 U7 T2 (S5): fila de Ajustes › Datos con la copia previa al vínculo (fecha,
// tamaño en registros, descargar y borrar con confirmación). Reutiliza la fila de
// copias previas; espera el copy EN diferido antes de pintar.
import { useLinkCopyReady } from '@/i18n/useLinkCopyReady'
import type { BackupFile } from '@/data/maintenance/backupFormat'
import type { SnapshotMeta } from '@/data/maintenance/snapshot'
import { PreMigrationSnapshotRow } from './PreMigrationSnapshotRow'

type Props = {
  load: () => Promise<SnapshotMeta | null>
  loadFile: (meta: SnapshotMeta) => Promise<BackupFile>
  download: (file: BackupFile) => Promise<void>
  onDelete: () => Promise<void> | void
}

const recordCount = (meta: SnapshotMeta): number =>
  Object.values(meta.tableCounts ?? {}).reduce((sum, count) => sum + (typeof count === 'number' ? count : 0), 0)

export const LinkSafetyCopyRow = ({ load, loadFile, download, onDelete }: Props) => {
  const ready = useLinkCopyReady()
  if (!ready) return null
  return (
    <PreMigrationSnapshotRow
      load={load}
      loadFile={loadFile}
      download={download}
      titleKey="vinculo.settings.copyTitle"
      descKey="vinculo.settings.copyDesc"
      downloadKey="vinculo.settings.download"
      descParams={(meta) => ({ count: recordCount(meta) })}
      onDelete={onDelete}
    />
  )
}
