// Contexto de pasos de la capa única de logros (07c H1): valor memoizado solo
// con stepDays, para que una escritura de otra familia no re-renderice a sus
// consumidores (useStepDays).
import { createContext, useContext } from 'react'
import type { DailyStepsEntry } from '@/domain/types'

export interface StepsContextValue {
  stepDays: DailyStepsEntry[]
}

export const StepsContext = createContext<StepsContextValue | null>(null)

export const useStepDays = (): DailyStepsEntry[] => {
  const value = useContext(StepsContext)
  if (!value) throw new Error('useStepDays requiere <AchievementsDataProvider>')
  return value.stepDays
}
