// Contexto de entrenamiento de la capa única de logros (07c H1): workouts, PRs,
// series completadas y racha. No depende de pasos, comidas, cuerpo ni claims,
// así una escritura de otra familia no re-renderiza a sus consumidores.
import { createContext, useContext } from 'react'
import type { PRRecord, StreakResult, Workout, WorkoutSet } from '@/domain/types'

export interface TrainingStatsContextValue {
  workouts: Workout[]
  prs: PRRecord[]
  bestPrs: PRRecord[]
  prMap: Map<number, PRRecord>
  prByKey: Map<string, PRRecord>
  prMaxWeight: Map<number, number>
  completedSets: WorkoutSet[]
  streak: StreakResult
}

export const TrainingStatsContext = createContext<TrainingStatsContextValue | null>(null)

export const useTrainingStats = (): TrainingStatsContextValue => {
  const value = useContext(TrainingStatsContext)
  if (!value) throw new Error('useTrainingStats requiere <AchievementsDataProvider>')
  return value
}

export const useCompletedSets = (): WorkoutSet[] => useTrainingStats().completedSets
