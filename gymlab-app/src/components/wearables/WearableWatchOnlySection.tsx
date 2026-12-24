// Entrenos que solo existen en el reloj: se muestran acá con día y duración y,
// si el reloj lo envía, calorías. No hay BPM en el dato: nunca se inventa.
import { useTranslation } from 'react-i18next'
import type { AppLanguage } from '@/contracts/language'
import type { WearableOverviewWatchSession } from '@/domain/wearables'
import { formatDurationMinutes, formatNumber } from '@/lib/intl'
import { formatWeekday, sessionMinutes } from './wearableFormat'

type Props = {
  sessions: readonly WearableOverviewWatchSession[]
}

export const WearableWatchOnlySection = ({ sessions }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  if (sessions.length === 0) return null

  const labelFor = (session: WearableOverviewWatchSession): string => {
    if (session.title && session.title.trim() !== '') return session.title
    switch (session.type) {
      case 'walking':
        return t('wearables.typeWalking')
      case 'running':
        return t('wearables.typeRunning')
      case 'strength_training':
        return t('wearables.typeStrength')
      case 'cycling':
        return t('wearables.typeCycling')
      case 'swimming':
        return t('wearables.typeSwimming')
      case 'other':
        return t('wearables.typeOther')
      default:
        return session.type.replace(/_/g, ' ')
    }
  }

  return (
    <section className="border-t border-border/40 pt-4">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
        {t('wearables.watchOnlyTitle')}
      </h2>
      <ul className="mt-1">
        {sessions.map((session) => {
          const minutes = sessionMinutes(session.startMs, session.endMs)
          return (
            <li
              key={session.sessionKey}
              className="flex min-h-[52px] items-center justify-between gap-3 border-t border-border/40 py-2 first:border-t-0"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-fg">{labelFor(session)}</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {formatWeekday(session.localDate, lang)} · {formatDurationMinutes(minutes)}
                </p>
              </div>
              {session.calories !== null && (
                <p className="shrink-0 font-display text-xl font-light tabular-nums text-fg">
                  {formatNumber(session.calories, lang)}{' '}
                  <small className="font-body text-xs font-normal text-muted">
                    {t('wearables.kcal')}
                  </small>
                </p>
              )}
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-[11px] leading-relaxed text-muted">{t('wearables.watchOnlyNote')}</p>
    </section>
  )
}
