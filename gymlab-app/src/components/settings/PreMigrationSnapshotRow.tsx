// F148.5 (a2): Ajustes › Datos ofrece la copia guardada antes de la última actualización
// de la base. Solo aparece si existe una copia. Dependencias por props para testear.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import {
  useSnapshotMaintenance,
  type BackupFile,
  type MigrationSnapshot,
  type SnapshotMeta,
} from '@/hooks/useSnapshotMaintenance'

type SnapshotWithTables = SnapshotMeta & { tables?: Record<string, unknown[]> }

type PreMigrationSnapshotRowProps = {
  load: () => Promise<SnapshotWithTables | null>
  download: (file: BackupFile) => Promise<void>
  // El payload completo se carga recién al tocar «Descargar».
  loadFile?: (snapshot: SnapshotMeta) => Promise<BackupFile>
  // La misma fila sirve para la copia previa a restaurar (Task 4 del motor de identidad).
  titleKey?: 'ajustes.preMigrationSnapshot' | 'ajustes.restoreCopy'
  descKey?: 'ajustes.preMigrationSnapshotDesc' | 'ajustes.restoreCopyDesc'
}

const defaultLoadFile = async (
  snapshot: SnapshotWithTables,
  loadSnapshotBackupFile: (snapshot: SnapshotMeta) => Promise<BackupFile>,
  snapshotToBackupFile: (snapshot: MigrationSnapshot) => BackupFile,
): Promise<BackupFile> =>
  snapshot.tables
    ? snapshotToBackupFile(snapshot as MigrationSnapshot)
    : loadSnapshotBackupFile(snapshot)

export const PreMigrationSnapshotRow = ({
  load,
  download,
  loadFile,
  titleKey = 'ajustes.preMigrationSnapshot',
  descKey = 'ajustes.preMigrationSnapshotDesc',
}: PreMigrationSnapshotRowProps) => {
  const { t, i18n } = useTranslation()
  const { loadSnapshotBackupFile, snapshotToBackupFile } = useSnapshotMaintenance()
  const [snapshot, setSnapshot] = useState<SnapshotWithTables | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const busyRef = useRef(false)

  useEffect(() => {
    let alive = true
    load()
      .then((s) => {
        if (alive) setSnapshot(s)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [load])

  if (!snapshot) return null
  const date = new Date(snapshot.createdAt).toLocaleDateString(i18n.language)

  const handleDownload = async () => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setFailed(false)
    try {
      const file = await (loadFile ?? ((target: SnapshotWithTables) =>
        defaultLoadFile(target, loadSnapshotBackupFile, snapshotToBackupFile)))(snapshot)
      await download(file)
    } catch {
      setFailed(true)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 border-t border-border/30 pt-2">
      <div className="min-w-0">
        <p className="text-xs font-medium text-fg">{t(titleKey)}</p>
        <p className="text-[11px] text-muted">{t(descKey, { date })}</p>
        {failed && (
          <p role="alert" className="text-[11px] text-danger">
            {t('ajustes.backupExportError')}
          </p>
        )}
      </div>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleDownload()}>
        <Download className="size-4" aria-hidden />
        {t('ajustes.preMigrationSnapshotDownload')}
      </Button>
    </div>
  )
}
