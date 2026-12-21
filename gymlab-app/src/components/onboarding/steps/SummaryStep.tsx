// Paso 7 — Resumen: plan, intereses y términos.
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { PlanCoverageNote } from '@/components/routines/PlanCoverageNote'
import { PlanPreview } from '@/components/routines/PlanPreview'
import type { AppLanguage } from '@/contracts/language'
import type { RoutinePlan } from '@/domain/routineResolution'
import type { Exercise, GuideCategory, MuscleGroup } from '@/domain/types'
import { localizeExercise } from '@/i18n/catalog/exercises'
import { localizeMuscleGroup } from '@/i18n/catalog/labels'
import { GUIDE_OPTIONS } from './labels'
import { Kicker, StepHeading } from './shared'
import type { StepProps } from './types'

export const SummaryStep = ({
  state,
  onChange,
  plan,
  exerciseById,
}: StepProps & { plan: RoutinePlan | undefined; exerciseById: ReadonlyMap<number, Exercise> }) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const toggleInterest = (v: GuideCategory) =>
    onChange({
      guideInterests: state.guideInterests.includes(v)
        ? state.guideInterests.filter((i) => i !== v)
        : [...state.guideInterests, v],
    })
  const exerciseName = (id: number) => {
    const exercise = exerciseById.get(id)
    return exercise ? localizeExercise(exercise, lang).name : t('planner.exerciseFallback', { id })
  }
  const muscleLabel = (group: MuscleGroup) => localizeMuscleGroup(group, lang)
  return (
    <div>
      <StepHeading title={t('onboarding.resumenTitulo')} subtitle={t('onboarding.resumenDescripcion')} />
      {plan ? (
        <div className="mt-5 border-t border-border/40 pt-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
            {t('onboarding.planTitulo')}
          </p>
          <p className="mt-1 font-display text-lg font-light text-fg">{plan.title}</p>
          <p className="mt-0.5 text-xs text-muted">
            {t(plan.source === 'predefined' ? 'onboarding.planPredefinido' : 'onboarding.planGenerado')}
          </p>
          {plan.days.length === 0 ? (
            <p role="alert" className="mt-3 text-sm text-danger">
              {t('onboarding.planVacio')}
            </p>
          ) : (
            <div className="mt-3">
              <PlanPreview
                plan={plan}
                exerciseName={exerciseName}
                exerciseGroup={(id) => exerciseById.get(id)?.muscleGroup}
                muscleLabel={muscleLabel}
              />
            </div>
          )}
        </div>
      ) : (
        <p className="mt-5 border-t border-border/40 pt-3 text-sm text-muted">{t('onboarding.sinRutina')}</p>
      )}
      {plan ? (
        <div className="mt-3">
          <PlanCoverageNote omittedGroups={plan.coverage.omittedGroups.map(muscleLabel)} droppedDays={plan.coverage.droppedDays} />
        </div>
      ) : null}
      <Kicker>{t('onboarding.intereses')}</Kicker>
      <div className="mt-2 flex flex-wrap gap-2">
        {GUIDE_OPTIONS.map((guide) => {
          const selected = state.guideInterests.includes(guide.value)
          return (
            <button
              key={guide.value}
              type="button"
              aria-pressed={selected}
              onClick={() => toggleInterest(guide.value)}
              className={`min-h-11 rounded-full border px-3 text-[11px] transition-colors ${
                selected ? 'border-cta bg-cta/10 text-gold-bright' : 'border-border/60 text-muted'
              }`}
            >
              {t(guide.labelKey)}
            </button>
          )
        })}
      </div>
      <label className="mt-5 flex min-h-11 cursor-pointer items-start gap-3 border-t border-border/40 pt-3">
        <input
          type="checkbox"
          checked={state.acceptedTerms}
          onChange={(e) => onChange({ acceptedTerms: e.target.checked })}
          className="mt-0.5 size-5 accent-cta"
        />
        <span className="text-sm text-muted">
          <Trans i18nKey="onboarding.terminos">
            He leído y acepto los <Link to="/terminos" className="text-accent-soft underline">términos de uso</Link> y la{' '}
            <Link to="/privacidad" className="text-accent-soft underline">política de privacidad</Link> de GymLab.
          </Trans>
        </span>
      </label>
      <p className="mt-3 text-xs text-muted">{t('onboarding.telemetryAviso')}</p>
    </div>
  )
}
