// Explorador de músculos (F155.2): clasifica el catálogo por slug con los pesos del mapa.
// Puro: recibe los pesos de cada ejercicio ya resueltos, no sabe de Dexie ni de React.
import { MUSCLE_SLUGS, PRIMARY_WEIGHT, type MuscleSlug } from './muscleMap'

export interface MuscleExerciseCounts {
  // Ejercicios donde el músculo es motor principal (peso >= 1).
  primary: number
  // Ejercicios donde solo asiste (0 < peso < 1).
  secondary: number
}

const zeroed = (): Record<MuscleSlug, MuscleExerciseCounts> =>
  Object.fromEntries(
    MUSCLE_SLUGS.map((slug) => [slug, { primary: 0, secondary: 0 }]),
  ) as Record<MuscleSlug, MuscleExerciseCounts>

export const countMuscles = (
  exercises: readonly { id: number }[],
  weightsOf: (exerciseId: number) => Partial<Record<MuscleSlug, number>>,
): Record<MuscleSlug, MuscleExerciseCounts> => {
  const counts = zeroed()
  for (const exercise of exercises) {
    const weights = weightsOf(exercise.id)
    for (const [slug, weight] of Object.entries(weights) as [MuscleSlug, number][]) {
      if (!(weight > 0)) continue
      if (weight >= PRIMARY_WEIGHT) counts[slug].primary += 1
      else counts[slug].secondary += 1
    }
  }
  return counts
}
