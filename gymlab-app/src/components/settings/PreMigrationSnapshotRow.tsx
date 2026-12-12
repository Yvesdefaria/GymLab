// F148.5 (a2): Ajustes › Datos ofrece la copia guardada antes de la última actualización
// de la base. Solo aparece si existe una copia. Dependencias por props para testear.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import type { BackupFile } from '@/data/backup'
import { snapshotToBackupFile, type MigrationSnapshot } from '@/data/migrationSnapshot'

type PreMigrationSnapshotRowProps = {
  load: () => Promise<MigrationSnapshot | null>
  download: (file: BackupFile) => Promise<void>
}

export const PreMigrationSnapshotRow = ({ load, download }: PreMigrationSnapshotRowProps) => {
  const { t, i18n } = useTranslation()
  const [snapshot, setSnapshot] = useState<MigrationSnapshot | null>(null)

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

  return (
    <div className="flex items-center justify-between gap-3 border-t border-border/30 pt-2">
      <div className="min-w-0">
        <p className="text-xs font-medium text-fg">{t('ajustes.preMigrationSnapshot')}</p>
        <p className="text-[11px] text-muted">{t('ajustes.preMigrationSnapshotDesc', { date })}</p>
      </div>
      <Button size="sm" variant="outline" onClick={() => void download(snapshotToBackupFile(snapshot))}>
        <Download className="size-4" aria-hidden />
        {t('ajustes.preMigrationSnapshotDownload')}
      </Button>
    </div>
  )
}
