// Paso 2 — Objetivo y nivel (la única pantalla con dos decisiones).
import { useTranslation } from 'react-i18next'
import { LEVELS, OBJECTIVES } from '@/domain/catalog'
import { LEVEL_LABEL_KEYS, OBJECTIVE_LABEL_KEYS } from './labels'
import { ChoiceGroup, ChoiceRow, Kicker, StepHeading } from './shared'
import type { StepProps } from './types'

export const ObjectiveStep = ({ state, onChange }: StepProps) => {
  const { t } = useTranslation()
  return (
    <div>
      <StepHeading title={t('onboarding.objetivoTitulo')} subtitle={t('onboarding.objetivoDescripcion')} />
      <ChoiceGroup label={t('onboarding.objetivoTitulo')}>
        {OBJECTIVES.map((objective) => (
          <ChoiceRow
            key={objective}
            selected={state.objective === objective}
            onSelect={() => onChange({ objective })}
          >
            {t(OBJECTIVE_LABEL_KEYS[objective])}
          </ChoiceRow>
        ))}
      </ChoiceGroup>
      <Kicker>{t('onboarding.nivel')}</Kicker>
      <ChoiceGroup label={t('onboarding.nivel')}>
        {LEVELS.map((level) => (
          <ChoiceRow key={level} selected={state.level === level} onSelect={() => onChange({ level })}>
            {t(LEVEL_LABEL_KEYS[level])}
          </ChoiceRow>
        ))}
      </ChoiceGroup>
    </div>
  )
}
