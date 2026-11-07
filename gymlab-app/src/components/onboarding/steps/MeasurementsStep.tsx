// Paso 6 — Medidas: fecha, altura y peso.
import { useTranslation } from 'react-i18next'
import { DecimalInput } from '@/components/ui/DecimalInput'
import { toLocalDateStr } from '@/domain/dates'
import { HEIGHT_RANGE, isBirthDateValid, WEIGHT_RANGE } from '@/domain/onboarding'
import { applyUnits, parseWeightToKg } from '@/domain/settings'
import { Kicker, StepHeading, fieldClass } from './shared'
import type { StepProps } from './types'

export const MeasurementsStep = ({ state, onChange }: StepProps) => {
  const { t } = useTranslation()
  const showBirthError = state.birthDate !== '' && !isBirthDateValid(state.birthDate)
  const heightNum = state.heightCm ?? Number.NaN
  const showHeightError =
    state.heightCm !== undefined &&
    (state.heightCm === 0 || !Number.isFinite(heightNum) || heightNum < HEIGHT_RANGE.min || heightNum > HEIGHT_RANGE.max)
  const weightNum = state.weightKg ?? Number.NaN
  const weightKg = weightNum > 0 ? parseWeightToKg(weightNum, state.units) : 0
  const showWeightError =
    state.weightKg !== undefined &&
    (state.weightKg === 0 || !Number.isFinite(weightNum) || weightKg < WEIGHT_RANGE.min || weightKg > WEIGHT_RANGE.max)
  const weightUnit = state.units === 'lb' ? 'lb' : 'kg'
  const weightMin = Math.round(applyUnits(WEIGHT_RANGE.min, state.units))
  const weightMax = Math.round(applyUnits(WEIGHT_RANGE.max, state.units))
  return (
    <div>
      <StepHeading title={t('onboarding.medidasTitulo')} subtitle={t('onboarding.medidasDescripcion')} />
      <Kicker>{t('onboarding.fechaNacimiento')}</Kicker>
      <input
        type="date"
        value={state.birthDate}
        max={toLocalDateStr()}
        onChange={(e) => onChange({ birthDate: e.target.value })}
        aria-label={t('onboarding.fechaNacimiento')}
        className={fieldClass}
      />
      {showBirthError && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {t('onboarding.edadError')}
        </p>
      )}
      <Kicker>{t('onboarding.altura')}</Kicker>
      <DecimalInput
        value={state.heightCm}
        onChange={(v) => onChange({ heightCm: v })}
        placeholder={t('onboarding.ejemplo', { valor: '175' })}
        ariaLabel={t('onboarding.alturaCm')}
        className={fieldClass}
      />
      {showHeightError && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {t('onboarding.alturaError', { min: HEIGHT_RANGE.min, max: HEIGHT_RANGE.max })}
        </p>
      )}
      <Kicker>{t('onboarding.peso')}</Kicker>
      <DecimalInput
        value={state.weightKg}
        onChange={(v) => onChange({ weightKg: v })}
        placeholder={t('onboarding.ejemplo', { valor: state.units === 'lb' ? '165' : '75' })}
        ariaLabel={t('onboarding.pesoEn', { unidad: weightUnit })}
        className={fieldClass}
      />
      {showWeightError && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {t('onboarding.pesoError', { min: weightMin, max: weightMax, unidad: weightUnit })}
        </p>
      )}
    </div>
  )
}
