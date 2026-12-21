// Hoja de opciones del descanso (F144.8b2): modo Auto, presets y alertas.
// Recibe el estado ya derivado por RestTimer; no toca el store directamente.
import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Sparkles } from 'lucide-react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { RestAlertNotice } from '@/components/workout/RestAlertNotice'
import { isNative } from '@/platform'
import type { RestMode } from '@/domain/restSelection'

const PRESETS = [30, 60, 90, 120, 180]

type RestAlertWarning = ComponentProps<typeof RestAlertNotice>['warning']

type RestTimerOptionsProps = {
  isAuto: boolean
  restMode: RestMode
  restSeconds: number
  recommendationText: string
  recommendationReason: string | null
  restSound: boolean
  restVibrate: boolean
  updateSettings: (patch: { restSound?: boolean; restVibrate?: boolean }) => void
  restAlertWarning: RestAlertWarning
  dismissWarning: () => void
  isResting: boolean
  onSelectMode: (mode: RestMode) => void
  onStopRest: () => void
  onClose: () => void
  presetLabel: (seconds: number) => string
}

export const RestTimerOptions = ({
  isAuto,
  restMode,
  recommendationText,
  recommendationReason,
  restSound,
  restVibrate,
  updateSettings,
  restAlertWarning,
  dismissWarning,
  isResting,
  onSelectMode,
  onStopRest,
  onClose,
  presetLabel,
}: RestTimerOptionsProps) => {
  const { t } = useTranslation()
  const nativeAlerts = isNative()
  return (
    <BottomSheet title={t('workout.descanso')} subtitle={t('rest.sheetSubtitle')} onClose={onClose}>
      <button
        type="button"
        data-testid="rest-mode-auto"
        onClick={() => onSelectMode('auto')}
        aria-pressed={isAuto}
        aria-label={t('rest.autoAria')}
        className={`mt-2 flex w-full items-center gap-3 border-y border-border/40 py-2 text-left ${
          isAuto ? 'text-gold-bright' : 'text-fg'
        }`}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gold/10 text-gold">
          <Sparkles className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{t('rest.auto')}</span>
          <span className="block text-[10px] text-muted">
            {recommendationText}
            {recommendationReason ? ` · ${recommendationReason}` : ''}
          </span>
        </span>
        {isAuto && <Check className="size-3.5 text-gold" aria-hidden />}
      </button>

      <p className="mt-3 text-[8px] font-semibold uppercase tracking-[0.18em] text-muted">
        {t('rest.presets')}
      </p>
      <div className="mt-1 flex gap-1.5">
        {PRESETS.map((seconds) => (
          <button
            key={seconds}
            type="button"
            data-testid="rest-preset"
            data-preset={seconds}
            onClick={() => onSelectMode(seconds)}
            aria-pressed={restMode === seconds}
            className={`flex min-h-10 flex-1 items-center justify-center rounded-full border text-[10px] font-semibold ${
              restMode === seconds
                ? 'border-cta/55 bg-cta/10 text-gold-bright'
                : 'border-border text-muted'
            }`}
          >
            {presetLabel(seconds)}
          </button>
        ))}
      </div>

      <p className="mt-3 text-[8px] font-semibold uppercase tracking-[0.18em] text-muted">
        {t('rest.alerts')}
      </p>
      <div className="mt-1 border-t border-border/40">
        <div className="flex min-h-11 items-center justify-between text-sm">
          <span>{t('rest.sound')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={restSound}
            aria-label={t('rest.sound')}
            onClick={() => void updateSettings({ restSound: !restSound })}
            className={`relative h-6 w-10 rounded-full ${restSound ? 'bg-gold' : 'bg-fg/15'}`}
          >
            <span
              className={`absolute top-0.5 size-5 rounded-full bg-bg transition-transform ${
                restSound ? 'translate-x-[1.15rem]' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
        <div className="flex min-h-11 items-center justify-between border-t border-border/40 text-sm">
          <span>{t('rest.vibrate')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={restVibrate}
            aria-label={t('rest.vibrate')}
            onClick={() => void updateSettings({ restVibrate: !restVibrate })}
            className={`relative h-6 w-10 rounded-full ${restVibrate ? 'bg-gold' : 'bg-fg/15'}`}
          >
            <span
              className={`absolute top-0.5 size-5 rounded-full bg-bg transition-transform ${
                restVibrate ? 'translate-x-[1.15rem]' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </div>

      {(restAlertWarning !== null || isResting) && (
        <div className="mt-2">
          <RestAlertNotice
            warning={restAlertWarning}
            isNative={nativeAlerts}
            onDismiss={dismissWarning}
          />
        </div>
      )}

      <div className="mt-3 flex gap-2">
        {isResting && (
          <Button
            variant="outline"
            size="md"
            className="flex-1 text-danger hover:border-danger"
            onClick={onStopRest}
          >
            {t('rest.stop')}
          </Button>
        )}
        <Button size="md" className="flex-1" onClick={onClose}>
          {t('workout.listo')}
        </Button>
      </div>
    </BottomSheet>
  )
}
