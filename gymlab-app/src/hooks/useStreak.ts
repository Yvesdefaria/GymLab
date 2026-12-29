// Racha actual de entrenamiento a partir de los workouts ya cargados.
// `daysPerWeek` sale del plan activo: un plan de 2 días exige 2, no 3.
import { calcStreak } from '@/domain/streak'
import { localDateOf } from '@/domain/dates'
import type { Workout } from '@/domain/types'

// Cálculo puro compartido por el provider único (07c H4): misma racha sin otra lectura.
export const streakFromWorkouts = (workouts: readonly Workout[], daysPerWeek?: number) =>
  calcStreak(workouts.map(localDateOf), daysPerWeek)
