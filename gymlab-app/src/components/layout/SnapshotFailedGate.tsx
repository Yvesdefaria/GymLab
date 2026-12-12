// F148.5 (a2): pantalla cuando no se pudo guardar la copia previa a la actualización.
// Se muestra en lugar de toda la app (nada que lea Dexie se monta). Permite reintentar,
// descargar los datos tal como están instalados y, solo después de descargarlos,
// continuar sin copia. Las dependencias llegan por props para testear sin Dexie.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BackupFile } from '@/data/backup'

type SnapshotFailedGateProps = {
  onRetry: () => void
  onContinue: () => void
  exportInstalled: () => Promise<BackupFile>
  download: (file: BackupFile) => Promise<void>
}

type DownloadState = 'idle' | 'busy' | 'done' | 'error'

export const SnapshotFailedGate = ({ onRetry, onContinue, exportInstalled, download }: SnapshotFailedGateProps) => {
  const { t } = useTranslation()
  const [state, setState] = useState<DownloadState>('idle')

  const handleDownload = async () => {
    setState('busy')
    try {
      await download(await exportInstalled())
      setState('done')
    } catch {
      setState('error')
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg p-6 text-center">
      <p className="text-sm font-medium text-fg">{t('snapshotGate.titulo')}</p>
      <p className="max-w-[300px] text-xs leading-relaxed text-muted">{t('snapshotGate.cuerpo')}</p>
      <p className="max-w-[300px] text-xs font-medium text-fg">{t('snapshotGate.intactos')}</p>
      <div className="flex w-full max-w-[300px] flex-col gap-2 pt-2">
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] rounded-xl bg-cta px-4 text-sm font-medium text-accent-fg"
        >
          {t('snapshotGate.reintentar')}
        </button>
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={state === 'busy'}
          className="min-h-[44px] rounded-xl border border-border/60 px-4 text-sm font-medium text-fg disabled:opacity-50"
        >
          {t('snapshotGate.descargar')}
        </button>
        <button
          type="button"
          onClick={onContinue}
          disabled={state !== 'done'}
          className="min-h-[44px] rounded-xl px-4 text-sm text-muted disabled:opacity-40"
        >
          {t('snapshotGate.continuar')}
        </button>
      </div>
      <p role="status" className="max-w-[300px] text-xs text-accent-soft">
        {state === 'done' && t('snapshotGate.descargado')}
        {state === 'error' && t('snapshotGate.errorDescarga')}
      </p>
    </div>
  )
}
