// Tipos de la sesión activa (F144.4): el store y data/workoutSession comparten
// esta forma sin que data dependa de la capa de UI.
export interface ActiveSet {
  id: string
  exerciseId: number
  exerciseName: string
  setNumber: number
  weightKg: number
  reps: number
  completed: boolean
  isWarmup?: boolean
  rpe?: number
  rir?: number
  supersetGroup?: string
  // Cardio fields (when category === 'cardio')
  durationSeconds?: number
  distanceMeters?: number
}

// Ejercicio cargado en la sesión con su lista de series.
export interface ActiveExercise {
  exerciseId: number
  exerciseName: string
  supersetGroup?: string
  // Plan de origen (F155.3): se congela en el workout al terminar para el veredicto.
  targetSets?: number
  targetReps?: number
  sets: ActiveSet[]
}
