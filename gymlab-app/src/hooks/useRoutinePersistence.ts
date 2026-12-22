// Persistencia de un plan generado como rutina propia (F144.6): el page no
// importa el repo ni la función de persistencia.
import { useCallback } from 'react'
import { routineRepo } from '@/data/repositories/facades/routines'
import { persistPlanAsRoutine, planToRoutineDraft, type PersistPlanResult } from '@/data/routinePersistence'
import { runUserDataWrite } from '@/data/readOnlyGuard'

const READ_ONLY_PERSIST_RESULT: PersistPlanResult = {
  ok: false,
  error: new Error('solo lectura'),
}

export const useRoutinePersistence = () => {
  const persistPlan = useCallback(
    (draft: Parameters<typeof persistPlanAsRoutine>[1]) =>
      runUserDataWrite(READ_ONLY_PERSIST_RESULT, () => persistPlanAsRoutine(routineRepo, draft)),
    [],
  )
  return { persistPlan, planToRoutineDraft }
}
