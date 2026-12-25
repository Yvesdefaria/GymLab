// Bloque «Pulso» del detalle de sesión (F160/T5): curva o puntos escasos del
// reloj, estado vacío con actualizar o ausencia total si nunca hubo reloj.
import { useTranslation } from 'react-i18next'
import { RefreshCw } from 'lucide-react'
import type { AppLanguage } from '@/contracts/language'
import { useWorkoutHeartRate } from '@/hooks/useWearables'
import { LIVE_HEART_RATE_SOURCE } from '@/domain/liveHeartRate'
import { formatNumber } from '@/lib/intl'
import { Button } from '@/components/ui/Button'
import { HeartRateChart } from './HeartRateChart'

type Props = {
  workoutId: number
  durationMin?: number | null
}

export const WorkoutHeartRateBlock = ({ workoutId, durationMin = null }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const { heartRate, watchCalories, watchSession, status, loading, refresh } =
    useWorkoutHeartRate(workoutId)

  if (loading) return null
  const watchConnected = status === 'connected' || status === 'partial'
  const hasWatchData = watchCalories !== null || watchSession !== null
  if (!heartRate && !watchConnected && !hasWatchData) return null

  const caloriesLine =
    watchCalories !== null
      ? t('wearables.watchCalories', { calories: formatNumber(watchCalories, lang) })
      : null
  const pulseSourceLabel = heartRate
    ? heartRate.sourceLabel === LIVE_HEART_RATE_SOURCE
      ? t('wearables.sourceBluetooth')
      : heartRate.sourceLabel
    : null
  // Las calorías son de la app que escribió el entreno del reloj, nunca del pulso
  // en vivo por Bluetooth.
  const caloriesSourceLabel =
    watchSession && watchSession.sourceLabel !== LIVE_HEART_RATE_SOURCE
      ? watchSession.sourceLabel
      : null
  const sameSource =
    heartRate !== null &&
    heartRate.source !== LIVE_HEART_RATE_SOURCE &&
    pulseSourceLabel !== null &&
    caloriesSourceLabel !== null &&
    pulseSourceLabel === caloriesSourceLabel
  const pulseSourceLine =
    heartRate !== null &&
    pulseSourceLabel !== null &&
    (heartRate.source === LIVE_HEART_RATE_SOURCE ||
      (caloriesLine !== null &&
        caloriesSourceLabel !== null &&
        caloriesSourceLabel !== pulseSourceLabel))
      ? pulseSourceLabel
      : null
  const sourceCalories = caloriesLine
    ? sameSource
      ? `${pulseSourceLabel} · ${caloriesLine}`
      : caloriesSourceLabel
        ? `${caloriesSourceLabel} · ${caloriesLine}`
        : caloriesLine
    : null

  return (
    <section className="border-t border-border/40 pt-4">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
        {t('wearables.pulseTitle')}
      </h2>
      {heartRate ? (
        <>
          <div className="mt-2 flex items-baseline justify-between gap-3">
            <p className="font-display text-2xl font-light tabular-nums text-fg">
              {formatNumber(heartRate.avgBpm, lang)}{' '}
              <small className="font-body text-sm font-normal text-muted">
                {t('wearables.avgBpm')}
              </small>
            </p>
            <p className="font-display text-2xl font-light tabular-nums text-fg">
              {formatNumber(heartRate.maxBpm, lang)}{' '}
              <small className="font-body text-sm font-normal text-muted">
                {t('wearables.maxShort')}
              </small>
            </p>
          </div>
          <div className="mt-3">
            <HeartRateChart
              points={heartRate.points}
              curveKind={heartRate.curveKind}
              avgBpm={heartRate.avgBpm}
              maxBpm={heartRate.maxBpm}
              sampleCount={heartRate.sampleCount}
              durationMin={durationMin}
              showSparseHint
            />
          </div>
          {pulseSourceLine && (
            <p className="mt-2 text-[11px] text-muted">{pulseSourceLine}</p>
          )}
          {sourceCalories && (
            <p className="mt-2 text-[11px] text-muted">{sourceCalories}</p>
          )}
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-fg">{t('wearables.pulseEmpty')}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            {t('wearables.pulseEmptyHint')}
          </p>
          {sourceCalories && (
            <p className="mt-2 text-[11px] text-muted">{sourceCalories}</p>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 px-0 text-accent-soft"
            onClick={() => void refresh()}
          >
            <RefreshCw className="size-4" aria-hidden />
            {t('wearables.refresh')}
          </Button>
        </>
      )}
    </section>
  )
}
