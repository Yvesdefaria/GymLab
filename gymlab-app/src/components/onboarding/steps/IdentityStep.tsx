// Paso 5 — Identidad: nombre, unidades y sexo.
import { useTranslation } from 'react-i18next'
import { NAME_MAX_LENGTH } from '@/domain/profileMeta'
import { applyUnits, parseWeightToKg } from '@/domain/settings'
import { Kicker, Segmented, StepHeading, fieldClass } from './shared'
import type { StepProps } from './types'

export const IdentityStep = ({ state, onChange }: StepProps) => {
  const { t } = useTranslation()
  const switchUnits = (next: 'kg' | 'lb') => {
    if (next === state.units) return
    const value = state.weightKg
    if (value === undefined || !Number.isFinite(value)) {
      onChange({ units: next })
      return
    }
    const valueKg = parseWeightToKg(value, state.units)
    const shown = next === 'lb' ? applyUnits(valueKg, 'lb') : valueKg
    onChange({ units: next, weightKg: Math.round(shown * 10) / 10 })
  }
  return (
    <div>
      <StepHeading title={t('onboarding.identidadTitulo')} subtitle={t('onboarding.identidadDescripcion')} />
      <Kicker>{t('onboarding.nombre')}</Kicker>
      <input
        type="text"
        value={state.name}
        maxLength={NAME_MAX_LENGTH}
        autoComplete="name"
        placeholder={t('onboarding.nombreEjemplo')}
        aria-label={t('onboarding.nombre')}
        onChange={(e) => onChange({ name: e.target.value })}
        className={fieldClass}
      />
      <Kicker>{t('onboarding.unidadesPeso')}</Kicker>
      <Segmented
        label={t('onboarding.unidadesPeso')}
        options={['kg', 'lb'] as const}
        value={state.units}
        onChange={(value) => switchUnits(value)}
        format={(value) => (value === 'kg' ? t('onboarding.kg') : t('onboarding.lb'))}
      />
      <Kicker>{t('onboarding.sexo')}</Kicker>
      <Segmented
        label={t('onboarding.sexo')}
        options={['male', 'female'] as const}
        value={state.sex ?? ''}
        onChange={(value) => onChange({ sex: value })}
        format={(value) => (value === 'male' ? t('onboarding.hombre') : t('onboarding.mujer'))}
      />
    </div>
  )
}
