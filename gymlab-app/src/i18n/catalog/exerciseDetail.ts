// Overlay EN de pasos detallados de ejercicios (se carga solo en detalle/sesión).
import type { AppLanguage } from '@/contracts/language'
import type { Exercise } from '@/domain/types'
import { STEPS_BY_INSTRUCTION } from './exerciseSteps'
import { STEPS_BY_INSTRUCTION_EN } from './exerciseStepsEn'
import { CURATED_EXERCISES_EN } from './curatedExercisesEn'
import { localizeExercise } from './exercises'

export function localizeExerciseDetail(exercise: Exercise, lang: AppLanguage): Exercise {
  const curated = CURATED_EXERCISES_EN[exercise.slug]
  if (lang === 'es') {
    // El catálogo ampliado no guarda detailedSteps; se derivan en render desde la
    // plantilla de instrucciones (o la instrucción única de los curados).
    const detailedSteps = exercise.detailedSteps ?? STEPS_BY_INSTRUCTION[exercise.instructions]
    return detailedSteps === exercise.detailedSteps ? exercise : { ...exercise, detailedSteps }
  }
  const localized = localizeExercise(exercise, lang)
  const detailedSteps = curated?.detailedSteps ?? STEPS_BY_INSTRUCTION_EN[exercise.instructions] ?? exercise.detailedSteps
  if (detailedSteps === exercise.detailedSteps) return localized
  return { ...localized, detailedSteps }
}
