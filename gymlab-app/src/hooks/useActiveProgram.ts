// Hook que expone el programa de entrenamiento activo y su rutina asociada.
import { useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { activeProgramRepo, routineRepo } from '@/data/repositories/facades/routines'
import { runUserDataWrite } from '@/data/readOnlyGuard'

// Lee el programa activo (persistido) y resuelve la rutina correspondiente para mostrar el plan actual.
export const useActiveProgram = () => {
  const program = useLiveQuery(() => activeProgramRepo.get(), [])
  const routine = useLiveQuery(
    () => (program ? routineRepo.getById(program.routineId) : undefined),
    [program]
  )
  // Acciones (F144.6): la UI no importa activeProgramRepo.
  const setProgram = useCallback(
    (next: Parameters<typeof activeProgramRepo.set>[0]) =>
      runUserDataWrite(0, () => activeProgramRepo.set(next)),
    [],
  )
  const setDeload = useCallback(
    (active: boolean, until: string | null = null) =>
      runUserDataWrite(undefined, () => activeProgramRepo.setDeload(active, until)),
    [],
  )
  return { program, routine, setProgram, setDeload }
}
