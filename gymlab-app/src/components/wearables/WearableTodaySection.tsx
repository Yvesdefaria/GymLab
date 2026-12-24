// Bloque «Hoy» de Reloj: sueño y pulso en reposo. «Anoche» y «Hoy» solo se usan
// cuando el dato pertenece al día local actual; si no, se muestra su fecha.
import { useTranslation } from 'react-i18next'
import type { AppLanguage } from '@/contracts/language'
import { toLocalDateStr } from '@/domain/dates'
import type { WearableOverviewRestingHr, WearableOverviewSleep } from '@/domain/wearables'
import { formatDayShort, formatDurationMinutes, formatNumber } from '@/lib/intl'
import { sleepRangeParts } from './wearableFormat'

type Props = {
  lastSleep: WearableOverviewSleep | null
  restingHeartRate: WearableOverviewRestingHr | null
}

const rowClass =
  'flex min-h-[52px] items-center justify-between gap-3 border-t border-border/40 py-2 first:border-t-0'

export const WearableTodaySection = ({ lastSleep, restingHeartRate }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const today = toLocalDateStr()
  const sleepToday = lastSleep !== null && lastSleep.localDate === today
  const restingToday = restingHeartRate !== null && restingHeartRate.localDate === today
  const hasAny = lastSleep !== null || restingHeartRate !== null
  const heading =
    sleepToday || restingToday
      ? t('wearables.todayTitle')
      : hasAny
        ? t('wearables.latestTitle')
        : t('wearables.todayTitle')

  const range = lastSleep
    ? sleepRangeParts(lastSleep.startMs, lastSleep.endMs, lang)
    : null
  const sleepMeta = lastSleep
    ? [
        sleepToday
          ? t('wearables.lastNight')
          : formatDayShort(lastSleep.localDate, lang),
        range ? t('wearables.sleepRange', range) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null
  const restingMeta = restingHeartRate
    ? restingToday
      ? t('wearables.today')
      : formatDayShort(restingHeartRate.localDate, lang)
    : null

  return (
    <section className="border-t border-border/40 pt-4">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">{heading}</h2>
      <ul className="mt-1">
        <li className={rowClass}>
          <div className="min-w-0">
            <p className="text-sm text-fg">{t('wearables.sleep')}</p>
            {sleepMeta && <p className="mt-0.5 text-[11px] text-muted">{sleepMeta}</p>}
          </div>
          {lastSleep ? (
            <p className="shrink-0 font-display text-2xl font-light tabular-nums text-fg">
              {formatDurationMinutes(lastSleep.asleepMinutes)}
            </p>
          ) : (
            <p className="shrink-0 text-xs text-muted">{t('wearables.noData')}</p>
          )}
        </li>
        <li className={rowClass}>
          <div className="min-w-0">
            <p className="text-sm text-fg">{t('wearables.restingPulse')}</p>
            {restingMeta && <p className="mt-0.5 text-[11px] text-muted">{restingMeta}</p>}
          </div>
          {restingHeartRate ? (
            <p className="shrink-0 font-display text-2xl font-light tabular-nums text-fg">
              {formatNumber(restingHeartRate.bpm, lang)} {t('wearables.bpmUnit')}
            </p>
          ) : (
            <p className="shrink-0 text-xs text-muted">{t('wearables.noData')}</p>
          )}
        </li>
      </ul>
    </section>
  )
}
