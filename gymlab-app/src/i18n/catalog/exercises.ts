// Overlay EN de ejercicios: nombre e instrucciones (sin detailedSteps, que vive en
// exerciseDetail.ts para no cargar las plantillas de pasos en el arranque).
import type { AppLanguage } from '@/contracts/language'
import type { Exercise } from '@/domain/types'
import { EXERCISE_NAMES_EN } from './exerciseNamesEn'
import { INSTRUCTION_TEMPLATES_EN } from './instructionTemplatesEn'
import { CURATED_EXERCISES_EN } from './curatedExercisesEn'

export function localizeExercise(exercise: Exercise, lang: AppLanguage): Exercise {
  if (lang === 'es') return exercise
  const curated = CURATED_EXERCISES_EN[exercise.slug]
  const name = curated?.name ?? EXERCISE_NAMES_EN[exercise.externalId ?? ''] ?? exercise.name
  const instructions = curated?.instructions ?? INSTRUCTION_TEMPLATES_EN[exercise.instructions] ?? exercise.instructions
  if (name === exercise.name && instructions === exercise.instructions) return exercise
  return { ...exercise, name, instructions }
}
