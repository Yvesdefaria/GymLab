// Chip de pulso en vivo para la cabecera de la sesión activa (mockup 06). Se
// suscribe al servicio por su cuenta: solo este chip se repinta con cada bpm.
import { useTranslation } from 'react-i18next'
import { Heart } from 'lucide-react'
import type { AppLanguage } from '@/contracts/language'
import { useLiveHeartRateWorkout } from '@/hooks/useLiveHeartRate'
import { chipStateOf } from '@/domain/liveHeartRate'
import { formatNumber } from '@/lib/intl'

type Props = {
  startedAt: string | null
}

export const LiveHeartRateChip = ({ startedAt }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const { snapshot, reconnect } = useLiveHeartRateWorkout(startedAt)
  const state = chipStateOf(snapshot)
  if (state === 'hidden') return null

  const value = state === 'value' && snapshot.bpm !== null
  const label = value
    ? t('wearables.chipAriaValue', { bpm: formatNumber(snapshot.bpm!, lang) })
    : state === 'connecting'
      ? t('wearables.chipAriaConnecting')
      : state === 'noHeartRate'
        ? t('wearables.chipAriaNoHeartRate')
        : t('wearables.chipAriaNoSignal')
  const statusText =
    state === 'value'
      ? t('wearables.chipStatusConnected')
      : state === 'connecting'
        ? t('wearables.chipStatusConnecting')
        : state === 'noHeartRate'
          ? t('wearables.chipStatusNoHeartRate')
          : t('wearables.chipStatusNoSignal')
  const muted = state === 'noSignal' || state === 'noHeartRate'
  const retryable = state === 'noSignal' || state === 'noHeartRate'

  return (
    <>
      <button
        type="button"
        aria-label={label}
        data-live-heart-rate-state={state}
        onClick={retryable ? () => void reconnect() : undefined}
        className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border px-2.5 transition-colors ${
          muted ? 'text-muted' : 'text-fg'
        }`}
      >
        <Heart
          className={`size-[15px] shrink-0 fill-current ${
            muted ? 'text-muted' : 'text-accent'
          } ${state === 'connecting' ? 'animate-pulse motion-reduce:animate-none' : ''}`}
          aria-hidden
        />
        {value ? (
          <span className="font-display text-xl font-medium leading-none tabular-nums">
            {formatNumber(snapshot.bpm!, lang)}
          </span>
        ) : state === 'connecting' ? (
          <span className="font-body text-[13px] font-medium leading-none text-muted">…</span>
        ) : (
          <span className="font-display text-xl font-medium leading-none tabular-nums">—</span>
        )}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {statusText}
      </span>
    </>
  )
}
