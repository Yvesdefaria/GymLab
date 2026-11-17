// Cobertura planeada de una rutina (F155.1): cuántas series recibe cada músculo
// sumando todos los días del borrador. No mira el historial ni la fatiga: es lo que
// la rutina va a pedir antes de entrenarla.
import { MUSCLE_SLUGS, PRIMARY_WEIGHT, type MuscleSlug } from './muscleMap'

// Los 10 músculos que cuentan para el aviso «sin series». El resto se muestra como
// detalle: un día sin oblicuos no invalida la rutina.
export const MAIN_MUSCLES: readonly MuscleSlug[] = [
  'chest',
  'upper-back',
  'deltoids',
  'biceps',
  'triceps',
  'quadriceps',
  'hamstring',
  'gluteal',
  'calves',
  'abs',
]

export const SECONDARY_MUSCLES: readonly MuscleSlug[] = MUSCLE_SLUGS.filter(
  (slug) => !MAIN_MUSCLES.includes(slug),
)

export interface PlannedMuscleSets {
  // Series con peso 1.0: trabajo directo.
  direct: Record<MuscleSlug, number>
  // Series ponderadas con pesos 0 < w < 1: asistencia real, no trabajo directo.
  assistance: Record<MuscleSlug, number>
}

const zeroed = (): Record<MuscleSlug, number> =>
  Object.fromEntries(MUSCLE_SLUGS.map((slug) => [slug, 0])) as Record<MuscleSlug, number>

export const plannedMuscleSets = (
  items: readonly { exerciseId: number; targetSets: number }[],
  weightsFor: (exerciseId: number) => Partial<Record<MuscleSlug, number>>,
): PlannedMuscleSets => {
  const direct = zeroed()
  const assistance = zeroed()
  for (const item of items) {
    if (!(item.targetSets > 0)) continue
    const weights = weightsFor(item.exerciseId)
    for (const [slug, weight] of Object.entries(weights) as [MuscleSlug, number][]) {
      if (!(weight > 0)) continue
      // Un primario suma series completas; la asistencia se pondera por su 0.4.
      if (weight >= PRIMARY_WEIGHT) direct[slug] += item.targetSets
      else assistance[slug] += item.targetSets * weight
    }
  }
  return { direct, assistance }
}
