// Contratos compartidos de los módulos de la sesión activa (Fase 160 T3, 07c H9).
import type { Units } from '@/domain/settings'
import type { MuscleGroup, Objective } from '@/domain/types'

// Resumen de sesión guardada que se muestra tras finalizar.
export interface SessionSummary {
  workoutId: number
  totalVolume: number
  bodyweightReps: number
  completedSets: number
  totalSets: number
  durationMin: number
  prCount: number
  exerciseCount: number
  streak: number
  skippedSets: number
}

// Último ejercicio completado: alimenta la barra de descanso y su recomendación.
export interface LastCompletedExercise {
  muscleGroup?: MuscleGroup
  exerciseName: string
  rpe?: number
  rir?: number
}

// Ajustes de la sesión expuestos a bloques y acciones (un solo objeto memoizado).
export interface SessionSettings {
  keepScreenAwake: boolean
  confirmLeaveSession: boolean
  restVibrate: boolean
  autoStartRest: boolean
  loadProgressionPct: number
  showLoadSuggestion: boolean
  units: Units
  showRpe: boolean
  showRir: boolean
}

// Objetivo de la rutina activa, tal como lo consumen las recomendaciones de descanso.
export type SessionObjective = Objective
