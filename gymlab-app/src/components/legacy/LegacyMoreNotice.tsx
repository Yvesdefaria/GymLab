// F148.7 (Q3/Q12): aviso fijo en «Más» con días restantes, barra de progreso y login.
// En solo lectura avisa y en gracia ofrece reintentar; nunca aparece en un entreno (S7).
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLegacyWindow } from '@/hooks/legacyWindowContext'
import { useRetryGrace } from '@/hooks/useRetryGrace'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { LEGACY_WINDOW_DAYS } from '@/domain/legacyWindow'

export const LegacyMoreNotice = () => {
  const { t } = useTranslation()
  const value = useLegacyWindow()
  const { retrying, retry } = useRetryGrace(value)
  const hasActiveWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)

  if (!value || !value.loaded || hasActiveWorkout) return null
  const { window: windowState, isReadOnly, graceDaysLeft } = value
  if (windowState.phase === 'none') return null

  const loginLink = (reason = false) => (
    <Link
      to={reason ? '/cuenta/iniciar-sesion?reason=readOnly' : '/cuenta/iniciar-sesion'}
      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cta px-4 text-xs font-semibold text-on-gold"
    >
      {t('legacy.cta.login')}
    </Link>
  )

  return (
    <section id="cuenta" className="mb-4 border-b border-border/50 pb-4">
      <h2 className="font-display text-base text-fg">{t('legacy.more.title')}</h2>

      {graceDaysLeft !== null ? (
        <>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            {t('legacy.home.grace', { n: graceDaysLeft })}
          </p>
          <button
            type="button"
            onClick={() => void retry()}
            disabled={retrying}
            aria-busy={retrying}
            className="mt-2 inline-flex min-h-[44px] items-center rounded-xl border border-cta px-4 text-xs font-semibold text-accent-soft"
          >
            {t('legacy.cta.retry')}
          </button>
        </>
      ) : isReadOnly ? (
        <>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            {t('legacy.home.readOnly')}
          </p>
          <div className="mt-2">{loginLink(true)}</div>
        </>
      ) : (
        <>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            {t('legacy.more.body', { n: windowState.daysLeft ?? 0 })}
          </p>
          <div
            role="progressbar"
            aria-label={t('legacy.more.title')}
            aria-valuemin={0}
            aria-valuemax={LEGACY_WINDOW_DAYS}
            aria-valuenow={windowState.daysLeft ?? 0}
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border/60"
          >
            <div
              className="h-full rounded-full bg-cta"
              style={{
                width: `${Math.max(
                  0,
                  Math.min(100, ((windowState.daysLeft ?? 0) / LEGACY_WINDOW_DAYS) * 100),
                )}%`,
              }}
            />
          </div>
          <div className="mt-2">{loginLink()}</div>
        </>
      )}
    </section>
  )
}
