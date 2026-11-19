// Fachada de datos: resuelve el reparto muscular de un ejercicio con la semilla ya cargada.
// Vive en `data` (no en `domain`) para que el dominio siga siendo puro y el catálogo de
// free-exercise-db no se cuele en las funciones de cálculo.
import { MUSCLE_SEED } from '@/data/seed/muscles/muscleSeed'
import {
  isStretchExercise,
  resolveMuscles,
  type ExerciseMuscles,
  type MuscleBearingExercise,
  type MuscleSlug,
} from '@/domain/muscleMap'

export const musclesOf = (
  exercise: MuscleBearingExercise & { id: number; name?: string },
): ExerciseMuscles =>
  isStretchExercise(exercise)
    ? { weights: {}, source: 'none' }
    : resolveMuscles(exercise, MUSCLE_SEED[exercise.id])

// Reparto de un ejercicio dentro de un entreno ya registrado: el snapshot congelado gana;
// sin snapshot (entrenos previos a la Fase 152) se resuelve en vivo con el catálogo actual.
// Estiramientos/SMR no cuentan aunque un snapshot viejo les haya congelado músculos (F157.6).
export const musclesForWorkoutExercise = (
  snapshot: Record<number, Partial<Record<MuscleSlug, number>>> | undefined,
  exercise: MuscleBearingExercise & { id: number; name?: string },
): Partial<Record<MuscleSlug, number>> =>
  isStretchExercise(exercise) ? {} : (snapshot?.[exercise.id] ?? musclesOf(exercise).weights)
