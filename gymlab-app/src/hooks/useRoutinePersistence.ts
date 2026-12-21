// Persistencia de un plan generado como rutina propia (F144.6): el page no
// importa el repo ni la función de persistencia.
import { useCallback } from 'react'
import { routineRepo } from '@/data/repositories/facades/routines'
import { persistPlanAsRoutine, planToRoutineDraft } from '@/data/routinePersistence'

export const useRoutinePersistence = () => {
  const persistPlan = useCallback(
    (draft: Parameters<typeof persistPlanAsRoutine>[1]) => persistPlanAsRoutine(routineRepo, draft),
    [],
  )
  return { persistPlan, planToRoutineDraft }
}
