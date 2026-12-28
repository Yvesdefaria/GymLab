// Segunda confirmación del reset con datos sin subir de otra cuenta (F148.8 S4):
// misma superficie que ResetConfirmSheet, con cancelar explícito para entrar con
// esa cuenta antes de borrar.
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'
import { haptics } from '@/lib/haptics'

interface ResetOtherAccountsSheetProps {
  busy: boolean
  error: boolean
  onConfirm: () => void
  onCancel: () => void
}

export const ResetOtherAccountsSheet = ({
  busy,
  error,
  onConfirm,
  onCancel,
}: ResetOtherAccountsSheetProps) => {
  const { t } = useTranslation()
  const requestClose = useCallback(() => {
    if (!busy) onCancel()
  }, [busy, onCancel])
  useOverlayDismiss(requestClose)

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={requestClose}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reset-other-accounts-title"
        onClick={(e) => e.stopPropagation()}
        className="panel-floating w-full max-w-md rounded-t-3xl p-5 sm:rounded-3xl"
      >
        <div className="mb-2 flex items-start justify-between gap-3">
          <h2
            id="reset-other-accounts-title"
            className="font-display text-lg font-bold text-fg"
          >
            {t('ajustes.resetOtrasCuentasTitulo')}
          </h2>
          <button
            type="button"
            onClick={requestClose}
            disabled={busy}
            aria-label={t('layout.confirm.close')}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:text-accent-soft disabled:opacity-50"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <p className="text-sm leading-relaxed text-muted">
          {t('ajustes.resetOtrasCuentasMensaje')}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-xs text-danger">
            {t('ajustes.resetError')}
          </p>
        )}
        <div className="mt-4 flex flex-col gap-2">
          <Button
            variant="danger"
            className="w-full"
            disabled={busy}
            onClick={() => {
              haptics(30)
              onConfirm()
            }}
          >
            {busy ? t('ajustes.resetEnProgreso') : t('ajustes.resetOtrasCuentasConfirmar')}
          </Button>
          <Button variant="outline" className="w-full" onClick={requestClose} disabled={busy}>
            {t('ajustes.cancelar')}
          </Button>
        </div>
      </div>
    </div>
  )
}
