// Claves de meta del estado persistido de logros (F158/T3). Viven en domain para
// que la capa de datos (bootstrap/repos) no dependa de hooks; el hook las re-exporta.
export const UNLOCKED_ACHIEVEMENTS_KEY = 'unlockedAchievements'
export const ACHIEVEMENT_COUNTS_KEY = 'achievementCounts'
export const COLLECTIBLES_KEY = 'collectibles'
export const ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY = 'achievementClaimsActivatedAt'
// Base de las medidas acumulativas al activar la política (JSON id→valor).
export const ACHIEVEMENT_CUMULATIVE_BASE_KEY = 'achievementCumulativeBase'
// Activación propia de las políticas sumadas después de F158 (JSON id→fecha local).
export const ACHIEVEMENT_POLICY_ACTIVATION_KEY = 'achievementPolicyActivation'
// Base de pr-10kg por ejercicio (JSON exerciseId→kg), capturada al activar.
export const ACHIEVEMENT_PR_BASE_KEY = 'achievementPrBase'
