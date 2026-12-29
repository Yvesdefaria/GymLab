// Zona de peligro (Nocturno Minimal): último grupo de la pantalla, rojo y sin
// relleno; el aviso va antes de la acción para que no se pulse por reflejo.
// F112/112.1: reset de fábrica con backup sugerido (D3), type-to-confirm (D2)
// y aviso si hay sesión activa (D5). F148.8: mensaje de subida bloqueada y segunda
// confirmación si otra cuenta tiene datos sin subir.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import type { I18nKey } from '@/i18n'
import type { FactoryResetBlockedReason } from '@/data/maintenance/reset'
import { useFactoryReset } from '@/hooks/useFactoryReset'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { settingsGroupClass, settingsRowClass } from './SettingsUI'
import { ResetInfoSheet } from './ResetInfoSheet'
import { ResetConfirmSheet } from './ResetConfirmSheet'
import { ResetOtherAccountsSheet } from './ResetOtherAccountsSheet'

const BLOCKED_NOTICE_KEYS: Record<FactoryResetBlockedReason, I18nKey> = {
  'upload-unavailable': 'ajustes.resetUploadUnavailable',
  'upload-offline': 'ajustes.resetUploadOffline',
  'upload-failed': 'ajustes.resetUploadFailed',
}

export const DangerZoneSection = () => {
  const { t } = useTranslation()
  const [sheet, setSheet] = useState<'info' | 'confirm' | null>(null)
  const {
    run,
    busy,
    error,
    blockedReason,
    needsOtherAccountsConfirm,
    clearError,
    cancelOtherAccounts,
    hasPendingWipe,
  } = useFactoryReset()
  // D5: aviso (no bloqueo) si hay una sesión empezada con ejercicios cargados.
  const hasActiveSession = useActiveWorkoutStore(
    (s) => s.startedAt !== null && s.exercises.length > 0
  )
  const notice = blockedReason ? t(BLOCKED_NOTICE_KEYS[blockedReason]) : null

  return (
    <section className={`${settingsGroupClass} border-danger/30`}>
      <h2 className="text-[10px] font-semibold uppercase leading-5 tracking-[0.2em] text-danger">
        {t('ajustes.zonaPeligro')}
      </h2>
      <p className="pb-1 pt-1 text-xs leading-relaxed text-muted">{t('ajustes.resetFabricaDesc')}</p>
      {hasPendingWipe && (
        <p role="status" className="pb-1 text-xs leading-relaxed text-danger">
          {t('ajustes.resetPendiente')}
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          clearError()
          setSheet('info')
        }}
        className={`${settingsRowClass} w-full text-left text-danger`}
      >
        <span>{t('ajustes.resetFabrica')}</span>
        <ChevronRight className="size-4 shrink-0" aria-hidden />
      </button>
      {sheet === 'info' && (
        <ResetInfoSheet
          hasActiveSession={hasActiveSession}
          onContinue={() => setSheet('confirm')}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'confirm' && !needsOtherAccountsConfirm && (
        <ResetConfirmSheet
          busy={busy}
          error={error}
          notice={notice}
          onConfirm={() => void run()}
          onClose={() => {
            clearError()
            setSheet(null)
          }}
        />
      )}
      {sheet === 'confirm' && needsOtherAccountsConfirm && (
        <ResetOtherAccountsSheet
          busy={busy}
          error={error}
          onConfirm={() => void run(true)}
          onCancel={() => {
            cancelOtherAccounts()
            clearError()
            setSheet(null)
          }}
        />
      )}
    </section>
  )
}
