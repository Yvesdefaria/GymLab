// F149.2 (S6, Q3): aviso de la sesión de cuenta en «Más». A ≤7 días, una línea
// discreta con los días que quedan; vencida, aviso claro con «Reconectar» (valida
// online sin borrar nada). Nunca aparece durante un entreno activo (S7).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSessionValidity, type SessionRevalidateOutcome } from '@/hooks/sessionValidityContext'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

export const SessionMoreNotice = () => {
  const { t } = useTranslation()
  const value = useSessionValidity()
  const hasActiveWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)
  const [feedback, setFeedback] = useState<SessionRevalidateOutcome | null>(null)

  if (!value || hasActiveWorkout || value.state === 'valid') return null

  if (value.state === 'warning') {
    return (
      <section data-testid="session-more-notice" className="mb-3">
        <p className="text-[11px] leading-relaxed text-muted">
          {t('cuenta.session.warning', { count: value.daysLeft })}
        </p>
      </section>
    )
  }

  const handleReconnect = async () => {
    setFeedback(null)
    const outcome = await value.revalidate()
    setFeedback(outcome)
  }

  return (
    <section data-testid="session-expired-notice" className="mb-3 border-b border-border/50 pb-3">
      <p className="text-[11px] leading-relaxed text-muted">{t('cuenta.session.expired')}</p>
      {(feedback === 'offline' || feedback === 'error') && (
        <p role="status" className="mt-1 text-[11px] leading-relaxed text-danger">
          {t('cuenta.session.expiredOffline')}
        </p>
      )}
      <button
        type="button"
        onClick={() => void handleReconnect()}
        disabled={value.revalidating}
        className="mt-2 inline-flex min-h-[44px] items-center rounded-xl bg-cta px-4 text-xs font-semibold text-on-gold disabled:opacity-60"
      >
        {value.revalidating ? t('cuenta.session.reconnecting') : t('cuenta.session.reconnect')}
      </button>
    </section>
  )
}
