// Acciones de rutina para la UI (F144.6): las lecturas reactivas siguen en
// useRoutines/useRoutineDetail; las mutaciones entran por este hook.
import { useCallback } from 'react'
import { routineRepo } from '@/data/repositories/facades/routines'
import { runUserDataWrite } from '@/data/readOnlyGuard'

export const useRoutineActions = () => {
  const createRoutine = useCallback(
    (draft: Parameters<typeof routineRepo.createRoutine>[0]) =>
      runUserDataWrite(0, () => routineRepo.createRoutine(draft)),
    [],
  )
  const updateRoutine = useCallback(
    (id: number, draft: Parameters<typeof routineRepo.updateRoutine>[1]) =>
      runUserDataWrite(undefined, () => routineRepo.updateRoutine(id, draft)),
    [],
  )
  const deleteRoutine = useCallback(
    (id: number) => runUserDataWrite(undefined, () => routineRepo.deleteRoutine(id)),
    [],
  )
  const getDays = useCallback((routineId: number) => routineRepo.getDays(routineId), [])
  const getItems = useCallback((dayId: number) => routineRepo.getItems(dayId), [])
  return { createRoutine, updateRoutine, deleteRoutine, getDays, getItems }
}
