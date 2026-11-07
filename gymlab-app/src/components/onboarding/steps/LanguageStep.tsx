// Paso 1 — Idioma.
import { useTranslation } from 'react-i18next'
import { ChoiceGroup, ChoiceRow, StepHeading } from './shared'
import type { StepProps } from './types'

export const LanguageStep = ({ state, onChange }: StepProps) => {
  const { t } = useTranslation()
  return (
    <div>
      <StepHeading title={t('onboarding.idiomaTitulo')} subtitle={t('onboarding.idiomaDescripcion')} />
      <ChoiceGroup label={t('onboarding.stepIdioma')}>
        <ChoiceRow selected={state.language === 'es'} onSelect={() => onChange({ language: 'es' })}>
          {t('onboarding.idiomaEspanol')}
        </ChoiceRow>
        <ChoiceRow selected={state.language === 'en'} onSelect={() => onChange({ language: 'en' })}>
          {t('onboarding.idiomaIngles')}
        </ChoiceRow>
      </ChoiceGroup>
    </div>
  )
}
