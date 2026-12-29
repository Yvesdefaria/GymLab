// Hook que consulta las series de un conjunto de workouts.
import { useLiveList } from './useLiveList'
import { workoutSetRepo } from '@/data/repositories/facades/workouts'

// Series de los workouts indicados (F144.6): para comparativas y deload sin que
// el componente importe el repositorio.
export const useWorkoutSetsByIds = (ids: number[]) => {
  const sets = useLiveList(() => workoutSetRepo.getByWorkoutIds(ids), [ids])
  return { sets }
}
