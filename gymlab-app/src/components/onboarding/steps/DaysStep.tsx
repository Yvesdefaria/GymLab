// Paso 3 — Días por semana.
import { useTranslation } from 'react-i18next'
import { ONBOARDING_DAYS_OPTIONS } from '@/domain/onboarding'
import { ChoiceGroup, ChoiceRow, StepHeading } from './shared'
import type { StepProps } from './types'

export const DaysStep = ({ state, onChange }: StepProps) => {
  const { t } = useTranslation()
  return (
    <div>
      <StepHeading title={t('onboarding.diasTitulo')} subtitle={t('onboarding.diasDescripcion')} />
      <ChoiceGroup label={t('onboarding.diasTitulo')}>
        {ONBOARDING_DAYS_OPTIONS.map((days) => (
          <ChoiceRow
            key={days}
            selected={state.daysPerWeek === days}
            onSelect={() => onChange({ daysPerWeek: days })}
            hint={days === 3 ? t('onboarding.diasRecomendado') : days === 4 ? t('onboarding.diasEquilibrio') : undefined}
          >
            {t('onboarding.dias', { count: days })}
          </ChoiceRow>
        ))}
      </ChoiceGroup>
    </div>
  )
}
