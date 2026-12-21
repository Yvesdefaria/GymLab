// Hook que calcula la racha actual de entrenamiento (días consecutivos) desde el dominio.
import { useLiveList } from './useLiveList'
import { workoutRepo } from '@/data/repositories/facades/workouts'
import { calcStreak } from '@/domain/streak'
import { localDateOf } from '@/domain/dates'
import type { Workout } from '@/domain/types'

// Cálculo puro compartido por el provider único (07c H4): misma racha sin otra lectura.
export const streakFromWorkouts = (workouts: readonly Workout[], daysPerWeek?: number) =>
  calcStreak(workouts.map(localDateOf), daysPerWeek)

// Obtiene las fechas de los workouts y delega en calcStreak el cálculo de la racha.
// `daysPerWeek` sale del plan activo: un plan de 2 días exige 2, no 3.
export const useStreak = (daysPerWeek?: number) => {
  const workouts = useLiveList(() => workoutRepo.getAll())
  return streakFromWorkouts(workouts, daysPerWeek)
}
