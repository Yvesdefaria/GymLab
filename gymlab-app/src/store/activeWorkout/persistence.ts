// Persistencia del store de sesión activa (F144.7): storage debounced, partialize
// y reconciliación del descanso al rehidratar.
import { reconcile, remainingSeconds } from '@/domain/countdown'
import { STORAGE_KEYS } from '@/domain/storageKeys'
import { createDebouncedPersistStorage } from '@/lib/debouncedPersistStorage'
import type { ActiveWorkoutState, PersistedActiveWorkoutState } from './types'

export const ACTIVE_WORKOUT_STORAGE_KEY = STORAGE_KEYS.activeWorkout

// Storage equivalente al default (createJSONStorage) pero con setItem diferido:
// mantiene el formato {state, version} para que la rehidratación sea idéntica.
export const activeWorkoutStorage = createDebouncedPersistStorage<PersistedActiveWorkoutState>({
  label: 'activeWorkout',
})

// Solo se persisten estos campos; undo y el resto del temporizador quedan en memoria.
export const activeWorkoutPartialize = (
  state: ActiveWorkoutState,
): PersistedActiveWorkoutState => ({
  workoutId: state.workoutId,
  startedAt: state.startedAt,
  routineId: state.routineId,
  routineDayId: state.routineDayId,
  exercises: state.exercises,
  sessionNote: state.sessionNote,
  restSeconds: state.restSeconds,
  // La selección de descanso es pegajosa entre recargas (F96, D2).
  restMode: state.restMode,
  routineRestSec: state.routineRestSec,
  autoRestSeconds: state.autoRestSeconds,
  warmupSeen: state.warmupSeen,
  // Sólo el deadline de un descanso activo (D4); sin descanso no se guarda nada.
  restEndsAt: state.isResting ? state.restEndsAt : null,
})

// Al rehidratar se recalcula el restante desde el deadline y se descarta si venció.
// Default-safe: sesiones previas a F96 no traen restEndsAt y quedan sin descanso.
export const activeWorkoutOnRehydrate =
  () =>
  (state: ActiveWorkoutState | undefined): void => {
    if (!state) return
    if (state.restEndsAt == null) {
      state.isResting = false
      state.restRemaining = 0
      return
    }
    const { next, finishedNow } = reconcile({
      endsAt: state.restEndsAt,
      pausedRemaining: null,
      totalSeconds: state.restSeconds,
    })
    state.restEndsAt = next.endsAt
    state.isResting = !finishedNow
    state.restRemaining = finishedNow ? 0 : remainingSeconds(next)
  }
