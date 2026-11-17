// Tipos internos del store de sesión activa (F144.7).
import type { ActiveExercise, ActiveSet } from '@/domain/activeSession'
import type { RestMode } from '@/domain/restSelection'

// Forma exacta que el persist guarda (lo que devuelve partialize): el storage
// diferido se tipa contra ella, no contra el estado completo del store.
export type PersistedActiveWorkoutState = {
  workoutId: number | null
  startedAt: string | null
  routineId: number | null
  routineDayId: number | null
  exercises: ActiveExercise[]
  // Nota libre de la sesión (F98.1): se persiste con el resto y se vuelca al guardar.
  sessionNote: string
  restSeconds: number
  // Modo de descanso (F96, D2): `auto` usa la recomendación/rutina; un número es un preset fijo.
  restMode: RestMode
  // restSec declarado por la rutina, resuelto antes que la heurística cuando no hay preset.
  routineRestSec: number | null
  // Última recomendación heurística conocida (la actualiza la UI de descanso).
  autoRestSeconds: number
  warmupSeen: boolean
  // Deadline del descanso en curso (F96, D4): sólo se escribe mientras isResting.
  restEndsAt: number | null
}

// Item para cargar un día de rutina en la sesión activa.
export interface RoutineDayLoadItem {
  exerciseId: number
  exerciseName: string
  restSec?: number
  supersetGroup?: string
  // Plan de origen (F155.3); opcional para no romper llamadas previas.
  targetSets?: number
  targetReps?: number
  sets: ActiveSet[]
}

// Claves i18n válidas para el copy del toast de deshacer (es/en tipadas desde es).
export type UndoMessageKey = 'layout.undo.eliminated' | 'layout.undo.added'

// Snapshot del estado para poder deshacer el último cambio. `messageKey` permite
// cambiar el copy del toast (p. ej. alta vs eliminación) y `run` ejecuta una acción
// propia cuando el undo no es una restauración de la sesión (F98.3/D9).
export interface UndoEntry {
  label: string
  messageKey?: UndoMessageKey
  snapshot: ActiveExercise[]
  run?: () => void
  ts: number
}

// Forma del estado y acciones públicas del store de sesión activa.
export interface ActiveWorkoutState {
  workoutId: number | null
  startedAt: string | null
  routineId: number | null
  routineDayId: number | null
  exercises: ActiveExercise[]
  restSeconds: number
  restRemaining: number
  sessionNote: string
  // Selección de descanso (F96, D2): modo pegajoso + insumos de la precedencia.
  restMode: RestMode
  routineRestSec: number | null
  autoRestSeconds: number
  // Deadline absoluto del descanso en curso; el restante siempre se deriva de aquí.
  restEndsAt: number | null
  isResting: boolean
  undoStack: UndoEntry[]
  // Calentamiento guiado: se muestra una vez por sesión (persiste entre recargas/navegación).
  warmupSeen: boolean

  startWorkout: (routineId?: number, routineDayId?: number) => void
  loadRoutineDay: (items: RoutineDayLoadItem[], routineId: number, routineDayId: number) => void
  markWarmupSeen: () => void
  // Actualiza la nota libre de la sesión; el persist diferido (91.2) la escribe.
  setSessionNote: (note: string) => void
  addExercise: (exerciseId: number, exerciseName: string, sets?: ActiveSet[]) => void
  removeExercise: (exerciseId: number) => void
  completeExercise: (exerciseId: number) => void
  addSet: (exerciseId: number) => void
  removeSet: (exerciseId: number, setId: string) => void
  updateSet: (
    exerciseId: number,
    setId: string,
    changes: Partial<
      Pick<
        ActiveSet,
        | 'weightKg'
        | 'reps'
        | 'completed'
        | 'rpe'
        | 'rir'
        | 'isWarmup'
        | 'supersetGroup'
        | 'durationSeconds'
        | 'distanceMeters'
      >
    >,
  ) => void
  // F118/G5: fija el objetivo ABSOLUTO del motor en las series pendientes de trabajo (no calentamiento).
  applyWeightToRemaining: (exerciseId: number, targetKg: number) => void
  applyEscalada: (exerciseId: number, weightsKg: number[]) => void
  // Inserta al inicio una serie de calentamiento (no peso de trabajo) y renumerar el resto.
  addWarmupSet: (exerciseId: number, weightKg: number) => void
  // Cambia el modo de descanso: `auto` o un preset explícito en segundos (F96, D2).
  setRestMode: (mode: RestMode) => void
  // Guarda la recomendación vigente para el modo Auto y refresca el preview resuelto.
  setAutoRestSeconds: (seconds: number) => void
  // Inicia el descanso resolviendo preset > restSec de rutina > recomendación.
  startRest: (recommendedSeconds?: number) => void
  // Repinta el descanso desde el deadline; devuelve true mientras siga activo.
  reconcileRest: () => boolean
  stopRest: () => void
  pushUndo: (label: string, options?: { messageKey?: UndoMessageKey; run?: () => void }) => void
  undo: () => boolean
  clearUndo: () => void
  reset: () => void
}

// Tipos mínimos de set/get que necesitan los slices (evitan acoplarlos a Zustand).
export type StoreSet = (
  partial: Partial<ActiveWorkoutState> | ((state: ActiveWorkoutState) => Partial<ActiveWorkoutState>),
) => void
export type StoreGet = () => ActiveWorkoutState
