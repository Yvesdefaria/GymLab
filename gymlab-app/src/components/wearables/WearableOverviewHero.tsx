// Estado del héroe de Reloj cuando la última sesión no tiene pulso: el siguiente
// dato disponible (sueño, pulso en reposo o entreno solo del reloj) carga el héroe.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { AppLanguage } from '@/contracts/language'
import { toLocalDateStr } from '@/domain/dates'
import type {
  WearableOverviewRestingHr,
  WearableOverviewSession,
  WearableOverviewSleep,
  WearableOverviewWatchSession,
} from '@/domain/wearables'
import { formatDate, formatDayShort, formatDurationMinutes, formatNumber } from '@/lib/intl'
import { HeartRateChart } from './HeartRateChart'
import { formatWeekday, sessionMinutes } from './wearableFormat'

type Props = {
  latestSession: WearableOverviewSession | null
  lastSleep: WearableOverviewSleep | null
  restingHeartRate: WearableOverviewRestingHr | null
  unmatchedWatchSessions: readonly WearableOverviewWatchSession[]
}

const bigClass =
  'mt-2 font-display text-6xl font-light leading-none tracking-tight tabular-nums text-fg'
const smallUnitClass = 'font-body text-[15px] font-normal tracking-normal text-muted'

export const WearableOverviewHero = ({
  latestSession,
  lastSleep,
  restingHeartRate,
  unmatchedWatchSessions,
}: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const today = toLocalDateStr()

  if (latestSession) {
    const { workout, heartRate } = latestSession
    const date = formatDate(workout.startedAt, lang, { day: 'numeric', month: 'short' })
    const durationMin =
      workout.finishedAt !== null
        ? sessionMinutes(Date.parse(workout.startedAt), Date.parse(workout.finishedAt))
        : null
    return (
      <section className="pt-2">
        <p className="kicker text-gold">{t('wearables.lastSessionPulse')}</p>
        <p className={bigClass}>
          {formatNumber(heartRate.avgBpm, lang)} <small className={smallUnitClass}>{t('wearables.avgBpm')}</small>
        </p>
        <p className="mt-2 text-[13px] text-muted">
          {date} ·{' '}
          {t('wearables.maxBpm', { bpm: formatNumber(heartRate.maxBpm, lang) })}
        </p>
        <div className="mt-3">
          <HeartRateChart
            points={heartRate.points}
            curveKind={heartRate.curveKind}
            avgBpm={heartRate.avgBpm}
            maxBpm={heartRate.maxBpm}
            sampleCount={heartRate.sampleCount}
            durationMin={durationMin}
          />
        </div>
        <Link
          to={`/entrenamiento/${workout.id}`}
          className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent-soft hover:text-gold-bright"
        >
          {t('wearables.viewSession')} <span aria-hidden>›</span>
        </Link>
      </section>
    )
  }

  if (lastSleep) {
    const isToday = lastSleep.localDate === today
    return (
      <section className="pt-2">
        <p className="kicker text-gold">
          {isToday
            ? t('wearables.lastNightSleep')
            : t('wearables.sleepNightOf', {
                date: formatDayShort(lastSleep.localDate, lang),
              })}
        </p>
        <p className={bigClass}>{formatDurationMinutes(lastSleep.asleepMinutes)}</p>
      </section>
    )
  }

  if (restingHeartRate) {
    const isToday = restingHeartRate.localDate === today
    return (
      <section className="pt-2">
        <p className="kicker text-gold">{t('wearables.restingPulse')}</p>
        <p className={bigClass}>
          {formatNumber(restingHeartRate.bpm, lang)}{' '}
          <small className={smallUnitClass}>{t('wearables.bpmUnit')}</small>
        </p>
        <p className="mt-2 text-[13px] text-muted">
          {isToday ? t('wearables.today') : formatDayShort(restingHeartRate.localDate, lang)}
        </p>
      </section>
    )
  }

  const session = unmatchedWatchSessions[0]
  if (!session) return null
  const minutes = sessionMinutes(session.startMs, session.endMs)
  return (
    <section className="pt-2">
      <p className="kicker text-gold">{t('wearables.watchOnlyTitle')}</p>
      <p className={bigClass}>{formatDurationMinutes(minutes)}</p>
      <p className="mt-2 text-[13px] text-muted">
        {formatWeekday(session.localDate, lang)}
        {session.calories !== null
          ? ` · ${formatNumber(session.calories, lang)} ${t('wearables.kcal')}`
          : ''}
      </p>
    </section>
  )
}
