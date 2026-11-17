// Cobertura planeada de la rutina que se está editando (F155.1): resuelve los músculos
// de cada ejercicio con `musclesOf` y agrega todos los días. La UI solo dibuja.
import { useMemo } from 'react'
import { musclesOf } from '@/data/exerciseMuscles'
import { MAIN_MUSCLES, plannedMuscleSets } from '@/domain/plannedCoverage'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'
import type { RoutineDraftDay } from '@/domain/routines'
import { useExerciseCatalog } from './useExerciseCatalog'

export interface RoutineCoverage {
  ready: boolean
  plannedSets: number
  dayCount: number
  direct: Record<MuscleSlug, number>
  assistance: Record<MuscleSlug, number>
  maxDirect: number
  top: MuscleSlug[]
  mainMissing: MuscleSlug[]
}

export const useRoutineCoverage = (days: readonly RoutineDraftDay[]): RoutineCoverage => {
  const { exercises, loading } = useExerciseCatalog()
  const byId = useMemo(() => new Map(exercises.map((ex) => [ex.id, ex] as const)), [exercises])
  const items = useMemo(() => days.flatMap((day) => day.items), [days])

  const { direct, assistance } = useMemo(
    () =>
      plannedMuscleSets(items, (exerciseId) => {
        const exercise = byId.get(exerciseId)
        return exercise ? musclesOf(exercise).weights : {}
      }),
    [items, byId],
  )

  const plannedSets = useMemo(
    () => items.reduce((sum, item) => sum + (item.targetSets > 0 ? item.targetSets : 0), 0),
    [items],
  )

  const maxDirect = useMemo(
    () => Math.max(0, ...MUSCLE_SLUGS.map((slug) => direct[slug])),
    [direct],
  )

  // Top-6 por series directas; el desempate usa asistencia y el orden anatómico.
  const top = useMemo(
    () =>
      MUSCLE_SLUGS.filter((slug) => direct[slug] > 0)
        .sort(
          (a, b) =>
            direct[b] - direct[a] ||
            assistance[b] - assistance[a] ||
            MUSCLE_SLUGS.indexOf(a) - MUSCLE_SLUGS.indexOf(b),
        )
        .slice(0, 6),
    [direct, assistance],
  )

  const mainMissing = useMemo(
    () => MAIN_MUSCLES.filter((slug) => direct[slug] === 0),
    [direct],
  )

  return {
    ready: !loading,
    plannedSets,
    dayCount: days.length,
    direct,
    assistance,
    maxDirect,
    top,
    mainMissing,
  }
}
