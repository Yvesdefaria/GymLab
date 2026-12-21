// Hook que consulta todas las series registradas (para cálculos globales de volumen y PRs).
import { useLiveList } from './useLiveList'
import { workoutSetRepo } from '@/data/repositories/facades/workouts'

// Devuelve el historial completo de series de todos los workouts.
export const useWorkoutSets = () => {
  const sets = useLiveList(() => workoutSetRepo.getAll())
  return { sets }
}

// Series de los workouts indicados (F144.6): para comparativas y deload sin que
// el componente importe el repositorio.
export const useWorkoutSetsByIds = (ids: number[]) => {
  const sets = useLiveList(() => workoutSetRepo.getByWorkoutIds(ids), [ids])
  return { sets }
}
