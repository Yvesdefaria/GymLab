// F148.5 (a2): Ajustes › Datos ofrece la copia guardada antes de la última actualización
// de la base. Solo aparece si existe una copia. Dependencias por props para testear.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ConfirmSheet } from '@/components/ui/ConfirmSheet'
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
  // La misma fila sirve para la copia previa a restaurar (Task 4 del motor de identidad)
  // y para la copia previa al vínculo (F150 U7).
  titleKey?: 'ajustes.preMigrationSnapshot' | 'ajustes.restoreCopy' | 'vinculo.settings.copyTitle'
  descKey?: 'ajustes.preMigrationSnapshotDesc' | 'ajustes.restoreCopyDesc' | 'vinculo.settings.copyDesc'
  downloadKey?: 'ajustes.preMigrationSnapshotDownload' | 'vinculo.settings.download'
  descParams?: (snapshot: SnapshotMeta) => Record<string, string | number>
  onDelete?: () => Promise<void> | void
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
  downloadKey = 'ajustes.preMigrationSnapshotDownload',
  descParams,
  onDelete,
}: PreMigrationSnapshotRowProps) => {
  const { t, i18n } = useTranslation()
  const { loadSnapshotBackupFile, snapshotToBackupFile } = useSnapshotMaintenance()
  const [snapshot, setSnapshot] = useState<SnapshotWithTables | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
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

  const handleDelete = async () => {
    if (!onDelete || deleting) return
    setDeleting(true)
    setDeleteFailed(false)
    try {
      await onDelete()
      setConfirmingDelete(false)
      setSnapshot(null)
    } catch {
      setConfirmingDelete(false)
      setDeleteFailed(true)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 border-t border-border/30 pt-2">
      <div className="min-w-0">
        <p className="text-xs font-medium text-fg">{t(titleKey)}</p>
        <p className="text-[11px] text-muted">{t(descKey, { date, ...(descParams?.(snapshot) ?? {}) })}</p>
        {failed && (
          <p role="alert" className="text-[11px] text-danger">
            {t('ajustes.backupExportError')}
          </p>
        )}
        {deleteFailed && (
          <p role="alert" className="text-[11px] text-danger">
            {t('vinculo.settings.deleteError')}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleDownload()}>
          <Download className="size-4" aria-hidden />
          {t(downloadKey)}
        </Button>
        {onDelete && (
          <Button
            size="sm"
            variant="outline"
            disabled={deleting}
            aria-label={t('vinculo.settings.delete')}
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      {confirmingDelete && (
        <ConfirmSheet
          title={t('vinculo.settings.deleteConfirmTitle')}
          message={t('vinculo.settings.deleteConfirmBody')}
          confirmLabel={t('vinculo.settings.deleteConfirmYes')}
          destructive
          busy={deleting}
          onCancel={() => {
            if (!deleting) setConfirmingDelete(false)
          }}
          onConfirm={() => void handleDelete()}
        />
      )}
    </div>
  )
}
