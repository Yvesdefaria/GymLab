// Hook que inicia sesiones de entrenamiento (libres o desde un día de rutina) con series precargadas.
import { useCallback } from 'react'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { useSessionPreload } from '@/hooks/useSessionPreload'
import { useExerciseRecents } from '@/hooks/useExerciseFavorites'
import { guardUserDataWrite } from '@/data/readOnlyGuard'

export interface StartRoutineDayItem {
  exerciseId: number
  exerciseName: string
  restSec?: number
  supersetGroup?: string
  targetSets: number
  targetReps: number
}

// Arranca la sesión en el store: precarga las series del ejercicio y lo registra en recientes.
export const useStartSession = () => {
  const { loadLastSets, buildSets } = useSessionPreload()
  const loadRoutineDay = useActiveWorkoutStore((s) => s.loadRoutineDay)
  const addExercise = useActiveWorkoutStore((s) => s.addExercise)
  const { record } = useExerciseRecents()

  // Añade un ejercicio libre a la sesión activa con sus sets iniciales.
  const startFreeExercise = useCallback(
    async (exerciseId: number, exerciseName: string) => {
      // S5: con un entreno exento activo esto suma un ejercicio a esa sesión; sin él
      // (arrancar de cero) queda bloqueado en solo lectura.
      if (!guardUserDataWrite('workout')) return
      const lastMap = await loadLastSets([exerciseId])
      const sets = buildSets(exerciseId, exerciseName, {
        targetSets: 0,
        targetReps: 0,
        last: lastMap.get(exerciseId),
      })
      addExercise(exerciseId, exerciseName, sets)
      void record(exerciseId)
    },
    [loadLastSets, buildSets, addExercise, record]
  )

  // Carga en el store un día completo de rutina, precargando las últimas cargas de cada ejercicio.
  const startRoutineDay = useCallback(
    async (items: StartRoutineDayItem[], routineId: number, routineDayId: number) => {
      // Cargar un día de rutina arranca un entreno nuevo: en solo lectura queda
      // bloqueado incluso si hay un entreno heredado en curso (S5).
      if (!guardUserDataWrite()) return
      const lastMap = await loadLastSets(items.map((it) => it.exerciseId))
      loadRoutineDay(
        items.map((it) => ({
          exerciseId: it.exerciseId,
          exerciseName: it.exerciseName,
          restSec: it.restSec,
          supersetGroup: it.supersetGroup,
          targetSets: it.targetSets,
          targetReps: it.targetReps,
          sets: buildSets(it.exerciseId, it.exerciseName, {
            targetSets: it.targetSets,
            targetReps: it.targetReps,
            last: lastMap.get(it.exerciseId),
          }),
        })),
        routineId,
        routineDayId
      )
    },
    [loadLastSets, buildSets, loadRoutineDay]
  )

  return { startFreeExercise, startRoutineDay }
}
