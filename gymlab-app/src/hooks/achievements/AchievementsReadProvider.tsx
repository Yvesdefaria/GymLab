// Contextos de lectura de logros (07c H1): claims/readModel separado del
// progreso derivado. Así un consumidor de savedIds/counts/collectibles no se
// re-renderiza cuando cambia una medida de otra familia.
import { createContext, useContext, type ReactNode } from 'react'
import type { AchievementClaimRow } from '@/domain/types'
import type { Collectible } from '@/domain/achievements'
import type { AchievementProgress } from '@/domain/achievementProgress'
import type { CycleProgress } from '@/domain/achievementClaims'
import type { AchievementStats } from '@/domain/achievementProgress'

export interface AchievementsReadContextValue {
  claims: AchievementClaimRow[]
  savedIds: string[]
  counts: Record<string, number>
  collectibles: Collectible[]
  activationLocalDate: string | null
}

export interface AchievementProgressContextValue {
  progress: Record<string, AchievementProgress>
  cycleProgress: Record<string, CycleProgress>
  stats: AchievementStats
}

export const AchievementsReadContext = createContext<AchievementsReadContextValue | null>(null)
export const AchievementProgressContext = createContext<AchievementProgressContextValue | null>(null)

export const AchievementsReadProvider = ({
  read,
  progress,
  children,
}: {
  read: AchievementsReadContextValue
  progress: AchievementProgressContextValue
  children: ReactNode
}) => (
  <AchievementsReadContext.Provider value={read}>
    <AchievementProgressContext.Provider value={progress}>
      {children}
    </AchievementProgressContext.Provider>
  </AchievementsReadContext.Provider>
)

export const useAchievementsRead = (): AchievementsReadContextValue => {
  const value = useContext(AchievementsReadContext)
  if (!value) throw new Error('useAchievementsRead requiere <AchievementsDataProvider>')
  return value
}

export const useSavedIds = (): string[] => useAchievementsRead().savedIds

export const useAchievementProgressState = (): AchievementProgressContextValue => {
  const value = useContext(AchievementProgressContext)
  if (!value) throw new Error('useAchievementProgressState requiere <AchievementsDataProvider>')
  return value
}
