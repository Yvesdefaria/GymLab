// Store de la sesión de entrenamiento activa (estado efímero) con Zustand.
// Composición de slices (F144.7): sesión/series, descanso, undo y persistencia.
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ActiveExercise } from '@/domain/activeSession'
import { playBoxingBellSound } from '@/lib/feedback'
import { track } from '@/lib/telemetry'
import { clearLiveHeartRateCaptureStorage } from '@/lib/liveHeartRateCaptureStorage'
import { toSets } from './activeWorkout/helpers'
import { createRestActions } from './activeWorkout/restActions'
import { createSessionActions } from './activeWorkout/sessionActions'
import { createUndoActions } from './activeWorkout/undoActions'
import {
  ACTIVE_WORKOUT_STORAGE_KEY,
  activeWorkoutOnRehydrate,
  activeWorkoutPartialize,
  activeWorkoutStorage,
} from './activeWorkout/persistence'
import type { ActiveWorkoutState, RoutineDayLoadItem } from './activeWorkout/types'

// La forma de la sesión activa vive en domain (F144.4); se re-exporta para no
// romper a los consumidores que ya la importan desde el store.
export type { ActiveExercise, ActiveSet } from '@/domain/activeSession'
export type { RoutineDayLoadItem, UndoMessageKey } from './activeWorkout/types'

// Estado inicial completo (sin acciones): lo comparten startWorkout/loadRoutineDay/reset.
const initialState: Omit<
  ActiveWorkoutState,
  | 'startWorkout'
  | 'loadRoutineDay'
  | 'markWarmupSeen'
  | 'setSessionNote'
  | 'addExercise'
  | 'removeExercise'
  | 'completeExercise'
  | 'addSet'
  | 'removeSet'
  | 'updateSet'
  | 'applyWeightToRemaining'
  | 'applyEscalada'
  | 'addWarmupSet'
  | 'setRestMode'
  | 'setAutoRestSeconds'
  | 'startRest'
  | 'reconcileRest'
  | 'stopRest'
  | 'pushUndo'
  | 'undo'
  | 'clearUndo'
  | 'reset'
> = {
  workoutId: null,
  startedAt: null,
  routineId: null,
  routineDayId: null,
  exercises: [],
  sessionNote: '',
  restSeconds: 90,
  restRemaining: 0,
  restMode: 'auto',
  routineRestSec: null,
  autoRestSeconds: 90,
  restEndsAt: null,
  isResting: false,
  undoStack: [],
  warmupSeen: false,
}

// Store global de la sesión activa persistido en el navegador.
// Consumir con selectores individuales para evitar re-renders del árbol.
export const useActiveWorkoutStore = create<ActiveWorkoutState>()(
  persist(
    (set, get) => ({
      ...initialState,

      startWorkout: (routineId, routineDayId) => {
        clearLiveHeartRateCaptureStorage()
        set({
          ...initialState,
          startedAt: new Date().toISOString(),
          routineId: routineId ?? null,
          routineDayId: routineDayId ?? null,
        })
        // Gong de campana: marca el inicio de la sesión.
        playBoxingBellSound()
        track('workout_started', { source: 'free' })
      },

      loadRoutineDay: (items: RoutineDayLoadItem[], routineId, routineDayId) => {
        clearLiveHeartRateCaptureStorage()
        const exercises: ActiveExercise[] = items.map((it) => ({
          exerciseId: it.exerciseId,
          exerciseName: it.exerciseName,
          supersetGroup: it.supersetGroup,
          targetSets: it.targetSets,
          targetReps: it.targetReps,
          // Si el día no define series, se crea una en blanco para poder editar.
          sets:
            it.sets.length > 0
              ? it.sets
              : toSets(it.exerciseId, it.exerciseName, [{ weightKg: 0, reps: 0 }]),
        }))
        // restSec declarado por la rutina (o null): en modo Auto manda antes que la heurística.
        const routineRestSec = items[0]?.restSec ?? null
        set({
          ...initialState,
          startedAt: new Date().toISOString(),
          routineId,
          routineDayId,
          exercises,
          restSeconds: routineRestSec ?? 90,
          routineRestSec,
        })
        // Gong de campana: marca el inicio de la sesión.
        playBoxingBellSound()
        track('workout_started', { source: 'routine', routineId: routineId ?? undefined })
      },

      ...createSessionActions(set, get),
      ...createRestActions(set, get),
      ...createUndoActions(set, get),

      reset: () => {
        clearLiveHeartRateCaptureStorage()
        set(initialState)
      },
    }),
    {
      name: ACTIVE_WORKOUT_STORAGE_KEY,
      partialize: activeWorkoutPartialize,
      onRehydrateStorage: activeWorkoutOnRehydrate,
      // Escrituras diferidas con flush al cerrar/ocultar la app (tarea 91.2).
      storage: activeWorkoutStorage,
    },
  ),
)
