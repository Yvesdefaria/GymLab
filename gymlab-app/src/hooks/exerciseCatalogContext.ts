// Contexto del catálogo compartido de ejercicios (Fase 160 T2, 07c H4).
import { createContext } from 'react'
import type { Exercise } from '@/domain/types'

export interface ExerciseCatalogValue {
  exercises: Exercise[]
  loading: boolean
}

export const ExerciseCatalogContext = createContext<ExerciseCatalogValue | null>(null)
