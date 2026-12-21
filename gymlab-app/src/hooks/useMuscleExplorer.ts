// Explorador de músculos (F155.2): conteos por slug y listas de ejercicios principales
// y secundarios, resueltas con `musclesOf`. El mejor peso sale de los PRs registrados.
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { musclesOf } from '@/data/exerciseMuscles'
import { countMuscles, type MuscleExerciseCounts } from '@/domain/muscleExplorer'
import { PRIMARY_WEIGHT, type MuscleSlug } from '@/domain/muscleMap'
import type { Exercise } from '@/domain/types'
import { localizeExercise } from '@/i18n/catalog/exercises'
import type { AppLanguage } from '@/contracts/language'
import { useExerciseCatalog } from './useExerciseCatalog'
import { useTrainingStats } from './achievements/TrainingStatsContext'

export interface MuscleExplorer {
  ready: boolean
  counts: Record<MuscleSlug, MuscleExerciseCounts>
  primaryOf: (slug: MuscleSlug) => Exercise[]
  secondaryOf: (slug: MuscleSlug) => Exercise[]
  bestWeightOf: (exerciseId: number) => number | undefined
}

export const useMuscleExplorer = (): MuscleExplorer => {
  const { exercises, loading } = useExerciseCatalog()
  const { prMaxWeight } = useTrainingStats()
  const { i18n } = useTranslation()
  const lang = i18n.language as AppLanguage

  // Resuelve los pesos una sola vez para los conteos y para las dos listas.
  const weighted = useMemo(
    () => exercises.map((exercise) => ({ exercise, weights: musclesOf(exercise).weights })),
    [exercises],
  )
  const weightsById = useMemo(
    () => new Map(weighted.map(({ exercise, weights }) => [exercise.id, weights] as const)),
    [weighted],
  )

  const counts = useMemo(
    () => countMuscles(exercises, (id) => weightsById.get(id) ?? {}),
    [exercises, weightsById],
  )

  const lists = useMemo(() => {
    const primary = new Map<MuscleSlug, Exercise[]>()
    const secondary = new Map<MuscleSlug, Exercise[]>()
    for (const { exercise, weights } of weighted) {
      for (const [slug, weight] of Object.entries(weights) as [MuscleSlug, number][]) {
        if (!(weight > 0)) continue
        const target = weight >= PRIMARY_WEIGHT ? primary : secondary
        const list = target.get(slug) ?? []
        list.push(exercise)
        target.set(slug, list)
      }
    }
    const byName = (a: Exercise, b: Exercise) =>
      localizeExercise(a, lang).name.localeCompare(localizeExercise(b, lang).name)
    for (const list of [...primary.values(), ...secondary.values()]) list.sort(byName)
    return { primary, secondary }
  }, [weighted, lang])

  const primaryOf = useCallback((slug: MuscleSlug) => lists.primary.get(slug) ?? [], [lists])
  const secondaryOf = useCallback((slug: MuscleSlug) => lists.secondary.get(slug) ?? [], [lists])
  const bestWeightOf = useCallback(
    (exerciseId: number) => prMaxWeight.get(exerciseId),
    [prMaxWeight],
  )

  return { ready: !loading, counts, primaryOf, secondaryOf, bestWeightOf }
}
