// F148.7 (Q3/Q6/Q12): línea compacta de la home. No se cierra, lleva a «Más › Cuenta»
// mientras la ventana está abierta, avisa la gracia y desaparece durante un entreno (S7).
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLegacyWindow } from '@/hooks/legacyWindowContext'
import { useRetryGrace } from '@/hooks/useRetryGrace'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

const lineClass =
  'flex min-h-[44px] flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-b border-border/40 px-4 py-1 text-[10.5px] leading-snug text-muted'

export const LegacyHomeLine = () => {
  const { t } = useTranslation()
  const value = useLegacyWindow()
  const { retrying, retry } = useRetryGrace(value)
  const hasActiveWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)

  if (!value || !value.loaded || hasActiveWorkout) return null
  const { window: windowState, isReadOnly, graceDaysLeft } = value

  if (graceDaysLeft !== null) {
    return (
      <div className={lineClass} data-testid="legacy-home-line">
        <span>{t('legacy.home.grace', { n: graceDaysLeft })}</span>
        <button
          type="button"
          onClick={() => void retry()}
          disabled={retrying}
          aria-busy={retrying}
          className="min-h-[44px] shrink-0 font-semibold text-accent-soft underline-offset-2 hover:underline"
        >
          {t('legacy.cta.retry')}
        </button>
      </div>
    )
  }

  if (isReadOnly) {
    return (
      <div className={lineClass} data-testid="legacy-home-line">
        <span>{t('legacy.home.readOnly')}</span>
        <Link
          to="/cuenta/iniciar-sesion?reason=readOnly"
          className="inline-flex min-h-[44px] shrink-0 items-center font-semibold text-accent-soft underline-offset-2 hover:underline"
        >
          {t('legacy.cta.login')}
        </Link>
      </div>
    )
  }

  if (windowState.phase !== 'open' || windowState.daysLeft === null) return null

  return (
    <div className={lineClass} data-testid="legacy-home-line">
      <Link to="/mas" className="flex min-h-[44px] w-full items-center justify-between gap-2">
        <span>{t('legacy.home.open', { n: windowState.daysLeft })}</span>
        <span className="shrink-0 font-semibold text-accent-soft">
          {' · '}
          {t('legacy.cta.login')}
        </span>
      </Link>
    </div>
  )
}
