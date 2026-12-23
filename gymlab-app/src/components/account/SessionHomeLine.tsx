// F149.2 (S6): línea compacta de la home con el aviso de la sesión de cuenta (a ≤7
// días) o el enlace a «Más» cuando ya venció. Desaparece durante un entreno (S7).
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useSessionValidity } from '@/hooks/sessionValidityContext'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

const lineClass =
  'flex min-h-[44px] flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-b border-border/40 px-4 py-1 text-[10.5px] leading-snug text-muted'

export const SessionHomeLine = () => {
  const { t } = useTranslation()
  const value = useSessionValidity()
  const hasActiveWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)

  if (!value || hasActiveWorkout || value.state === 'valid') return null

  if (value.state === 'warning') {
    return (
      <div className={lineClass} data-testid="session-home-line">
        <span>{t('cuenta.session.warning', { count: value.daysLeft })}</span>
      </div>
    )
  }

  return (
    <div className={lineClass} data-testid="session-home-line">
      <Link to="/mas" className="flex min-h-[44px] w-full items-center justify-between gap-2">
        <span>{t('cuenta.session.homeExpired')}</span>
        <span className="shrink-0 font-semibold text-accent-soft">
          {t('cuenta.session.reconnect')}
        </span>
      </Link>
    </div>
  )
}
