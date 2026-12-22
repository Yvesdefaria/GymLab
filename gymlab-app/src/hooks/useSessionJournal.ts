// Hook que gestiona la bitácora post-entreno (journal de sesión) por workout.
import { useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { sessionJournalRepo } from '@/data/repositories/facades/workouts'
import { guardUserDataWrite } from '@/data/readOnlyGuard'
import { track } from '@/lib/telemetry'
import { useLiveList } from './useLiveList'

// Consulta la entrada del journal para un workout concreto y expone guardar/eliminar.
export const useSessionJournal = (workoutId: number | null) => {
  const entry = useLiveQuery(
    () => (workoutId ? sessionJournalRepo.getByWorkout(workoutId) : Promise.resolve(undefined)),
    [workoutId],
  )

  const save = useCallback(
    async (data: {
      energy: 1 | 2 | 3 | 4 | 5
      sleep: 1 | 2 | 3 | 4 | 5
      mood: 1 | 2 | 3 | 4 | 5
      soreness: 1 | 2 | 3 | 4 | 5
    }) => {
      if (!workoutId) return
      if (!guardUserDataWrite()) return
      await sessionJournalRepo.upsert({ workoutId, ...data })
      track('entry_saved', {})
    },
    [workoutId],
  )

  const remove = useCallback(() => {
    if (!workoutId) return Promise.resolve()
    if (!guardUserDataWrite()) return Promise.resolve()
    return sessionJournalRepo.delete(workoutId)
  }, [workoutId])

  return { entry, save, remove }
}

// Todas las entradas del journal (F144.6): la home y el tab Entreno las consumen
// sin importar sessionJournalRepo.
export const useSessionJournals = () => useLiveList(() => sessionJournalRepo.getAll())
