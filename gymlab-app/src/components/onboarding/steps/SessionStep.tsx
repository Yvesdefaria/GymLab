// Paso 4 — Duración, cardio y equipamiento.
import { useTranslation } from 'react-i18next'
import { MATERIAL_BUCKETS, MATERIAL_PRESETS } from '@/domain/onboarding'
import { EquipmentFilter } from '@/components/equipment/EquipmentFilter'
import { useEquipmentStore } from '@/store/equipmentStore'
import { BUCKET_DESC_KEYS, BUCKET_LABEL_KEYS, CARDIO_OPTS, DURATION_OPTS } from './labels'
import { Kicker, Segmented, StepHeading } from './shared'
import type { StepProps } from './types'

export const SessionStep = ({ state, onChange }: StepProps) => {
  const { t } = useTranslation()
  const setSelected = useEquipmentStore((s) => s.setSelected)
  return (
    <div>
      <StepHeading title={t('onboarding.sesionTitulo')} subtitle={t('onboarding.sesionDescripcion')} />
      <Kicker>{t('onboarding.duracionSesion')}</Kicker>
      <Segmented
        label={t('onboarding.duracionSesion')}
        options={DURATION_OPTS}
        value={state.sessionDurationMin}
        onChange={(value) => onChange({ sessionDurationMin: value })}
        format={(value) => `${value} min`}
      />
      <Kicker>{t('onboarding.cardio')}</Kicker>
      <Segmented
        label={t('onboarding.cardio')}
        options={CARDIO_OPTS}
        value={state.cardioPerWeek}
        onChange={(value) => onChange({ cardioPerWeek: value })}
      />
      <Kicker>{t('onboarding.equipamientoTitulo')}</Kicker>
      <p className="mt-1 text-xs leading-relaxed text-muted">{t('onboarding.equipamientoDescripcion')}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {MATERIAL_BUCKETS.map((bucket) => {
          const selected = state.materialBucket === bucket
          return (
            <button
              key={bucket}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                // El preset siembra el equipamiento; los chips de abajo afinan. Una sola verdad.
                setSelected(MATERIAL_PRESETS[bucket])
                onChange({ materialBucket: bucket })
              }}
              className={`min-h-[58px] rounded-xl border px-3 py-2 text-left transition-colors ${
                selected ? 'border-cta bg-cta/10' : 'border-border'
              }`}
            >
              <span className="block text-[12.5px] font-medium leading-tight text-fg">
                {t(BUCKET_LABEL_KEYS[bucket])}
              </span>
              <span className="mt-0.5 block text-[10px] leading-tight text-muted">
                {t(BUCKET_DESC_KEYS[bucket])}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-3">
        <EquipmentFilter />
      </div>
    </div>
  )
}
