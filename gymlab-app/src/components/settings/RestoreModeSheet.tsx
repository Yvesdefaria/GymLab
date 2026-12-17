// Motor de identidad, Task 4: elegir cómo usar una copia al restaurar (F150.2 Q6/Q7).
// «Sobrescribir» reemplaza todo (antes se guarda una copia de los datos actuales);
// «Añadir» suma lo que falte sin duplicar. Una copia antigua (sin uid) solo sobrescribe.
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'

type Props = {
  canAdd: boolean
  busy: boolean
  onOverwrite: () => void
  onAdd: () => void
  onCancel: () => void
}

export const RestoreModeSheet = ({ canAdd, busy, onOverwrite, onAdd, onCancel }: Props) => {
  const { t } = useTranslation()
  // Mientras restaura no se puede cerrar: la operación sigue y recargaría la app después.
  const dismiss = () => {
    if (!busy) onCancel()
  }
  useOverlayDismiss(dismiss)
  const overwriteDesc = useId()
  const addDesc = useId()

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={dismiss}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={t('ajustes.restaurarBackupTitulo')}
        onClick={(e) => e.stopPropagation()}
        className="panel-floating w-full max-w-md p-5 sm:rounded-3xl"
      >
        <div className="mb-2 flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-fg">{t('ajustes.restaurarBackupTitulo')}</h2>
          <button
            onClick={onCancel}
            disabled={busy}
            aria-label={t('layout.confirm.close')}
            className="relative flex size-10 items-center justify-center rounded-xl border border-border text-muted after:absolute after:-inset-1 after:content-[''] hover:text-fg disabled:opacity-50"
          >
            <X className="size-5" />
          </button>
        </div>
        <p className="text-sm leading-relaxed text-muted">{t('ajustes.restaurarBackupMsg')}</p>

        <div className="mt-4 space-y-4">
          <div className="space-y-2">
            <p id={overwriteDesc} className="text-xs leading-relaxed text-muted">
              {t('ajustes.restaurarSobrescribirDesc')}
            </p>
            <Button
              variant="danger"
              size="md"
              className="w-full"
              onClick={onOverwrite}
              disabled={busy}
              aria-describedby={overwriteDesc}
            >
              {t('ajustes.restaurarSobrescribir')}
            </Button>
          </div>
          <div className="space-y-2">
            <p id={addDesc} className="text-xs leading-relaxed text-muted">
              {canAdd ? t('ajustes.restaurarAnadirDesc') : t('ajustes.restaurarSoloSobrescribir')}
            </p>
            <Button
              variant="primary"
              size="md"
              className="w-full"
              onClick={onAdd}
              disabled={busy || !canAdd}
              aria-describedby={addDesc}
            >
              {t('ajustes.restaurarAnadir')}
            </Button>
          </div>
          <Button variant="outline" size="md" className="w-full" onClick={onCancel} disabled={busy}>
            {t('ajustes.cancelar')}
          </Button>
        </div>
      </div>
    </div>
  )
}
