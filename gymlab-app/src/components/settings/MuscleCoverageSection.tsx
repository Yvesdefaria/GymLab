// Cobertura de la auditoría muscular: cuántos ejercicios tienen los músculos de precisión
// (semilla o manual) y cuántos solo pueden pintarse por grupo. Es el medidor que dice
// cuánto falta para que el mapa deje de ser aproximado (Fase 153.9).
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useExerciseCatalog } from '@/hooks/useExerciseCatalog'
import { useExerciseMuscles } from '@/hooks/useExerciseMuscles'
import { isStretchExercise } from '@/domain/muscleMap'
import { muscleCoverage } from '@/domain/muscleMap'
import { SectionLabel, settingsGroupClass, settingsRowClass } from './SettingsUI'

export const MuscleCoverageSection = () => {
  const { t } = useTranslation()
  const { musclesOf } = useExerciseMuscles()
  const { exercises } = useExerciseCatalog()
  const coverage = useMemo(
    () =>
      muscleCoverage(
        exercises
          .filter((exercise) => !isStretchExercise(exercise))
          .map((exercise) => musclesOf(exercise).source),
      ),
    [exercises, musclesOf],
  )

  return (
    <section className={settingsGroupClass}>
      <SectionLabel>{t('ajustes.coberturaMuscular')}</SectionLabel>
      <div className={settingsRowClass}>
        <p className="min-w-0 text-sm text-fg">
          {t('ajustes.coberturaMuscularDesc', {
            precise: coverage.precise,
            total: coverage.total,
            pct: coverage.pct,
          })}
        </p>
        <span className="shrink-0 text-sm tabular-nums text-muted">
          {coverage.precise}/{coverage.total}
        </span>
      </div>
      <p className="pb-1 text-[11px] leading-relaxed text-muted">
        {t('ajustes.coberturaMuscularFuente', {
          seed: coverage.seed,
          manual: coverage.manual,
          group: coverage.group + coverage.zones,
        })}
      </p>
    </section>
  )
}
