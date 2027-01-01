// F150 U7 (S11, L6): lectura reactiva de la espera de la primera descarga para que
// onboarding y tour no se adelanten a los datos de la cuenta. `undefined` = todavía cargando.
import { useLiveQuery } from 'dexie-react-hooks'
import { isAchievementWritesHeld } from '@/data/achievements/hold'

export const useInitialPullHoldActive = (): boolean | undefined =>
  useLiveQuery(() => isAchievementWritesHeld(), [])
