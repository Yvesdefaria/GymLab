// Puente UI → datos para el borrado de una sesión (Fase 160 Ola 2, S4): WorkoutDetail
// no importa data/workoutDeletion directamente.
import { deleteWorkoutSession as deleteWorkoutSessionData } from '@/data/workoutDeletion'
import { runUserDataWrite } from '@/data/readOnlyGuard'

export const useWorkoutDeletion = () => ({
  deleteWorkoutSession: (...args: Parameters<typeof deleteWorkoutSessionData>) =>
    runUserDataWrite(undefined, () => deleteWorkoutSessionData(...args)),
})
