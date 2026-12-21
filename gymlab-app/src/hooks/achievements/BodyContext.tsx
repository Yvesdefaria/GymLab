// Contexto de cuerpo, comidas, fotos y catálogo de la capa única de logros
// (07c H1): agrupa las medidas corporales/nutricionales para que sus
// consumidores no se suscriban a pasos ni entrenamiento.
import { createContext, useContext } from 'react'
import type {
  BodyWeightEntry,
  ExerciseCategory,
  MealEntry,
  MuscleGroup,
} from '@/domain/types'

export interface BodyContextValue {
  bodyWeights: BodyWeightEntry[]
  photoCount: number
  meals: MealEntry[]
  exerciseCategories: ReadonlyMap<number, ExerciseCategory>
  exerciseMuscles: ReadonlyMap<number, MuscleGroup>
  guideCount: number
}

export const BodyContext = createContext<BodyContextValue | null>(null)

export const useBodyData = (): BodyContextValue => {
  const value = useContext(BodyContext)
  if (!value) throw new Error('useBodyData requiere <AchievementsDataProvider>')
  return value
}

export const useBodyWeights = (): BodyWeightEntry[] => useBodyData().bodyWeights
