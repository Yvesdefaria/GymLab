// Payload de creación/edición de rutinas (F144.4). Es la forma que persiste el
// repositorio; vive en domain para que domain/routines no dependa de data.
import type { Level, Objective } from './types'

export interface RoutineDraft {
  slug: string
  title: string
  objective: Objective
  level: Level
  description: string
  days: RoutineDayDraft[]
  basedOnId?: number
  titleAuto?: 'plan' | 'source'
}

export interface RoutineDayDraft {
  name: string
  // Día del seed de origen cuando el borrador viene de clonar una predefinida.
  basedOnDayId?: number
  nameAuto?: 'day' | 'source'
  items: {
    exerciseId: number
    targetSets: number
    targetReps: number
    restSec: number
    order: number
    supersetGroup?: string
    notes?: string
  }[]
}

// Borrador de un ejercicio añadido a un día de rutina (F98.3); el `order` lo calcula el repo.
export interface RoutineItemDraft {
  exerciseId: number
  targetSets: number
  targetReps: number
  restSec: number
  supersetGroup?: string
  notes?: string
}
