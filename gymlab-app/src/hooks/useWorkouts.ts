// Hook que consulta un workout guardado y sus series asociadas.
import { useLiveQuery } from 'dexie-react-hooks'
import { useLiveList } from './useLiveList'
import { workoutRepo, workoutSetRepo } from '@/data/repositories/facades/workouts'

// Devuelve un workout concreto junto con sus series para la vista de detalle.
export const useWorkout = (id: number | null) => {
  const workout = useLiveQuery(
    () => (id ? workoutRepo.getById(id) : undefined),
    [id]
  )
  const sets = useLiveList(() => (id ? workoutSetRepo.getByWorkout(id) : []), [id])
  return { workout, sets }
}
