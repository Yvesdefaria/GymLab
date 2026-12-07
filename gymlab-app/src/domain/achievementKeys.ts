// Claves de meta del estado persistido de logros (F158/T3). Viven en domain para
// que la capa de datos (bootstrap/repos) no dependa de hooks; el hook las re-exporta.
export const UNLOCKED_ACHIEVEMENTS_KEY = 'unlockedAchievements'
export const ACHIEVEMENT_COUNTS_KEY = 'achievementCounts'
export const COLLECTIBLES_KEY = 'collectibles'
export const ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY = 'achievementClaimsActivatedAt'
// Base de las medidas acumulativas al activar la política (JSON id→valor).
export const ACHIEVEMENT_CUMULATIVE_BASE_KEY = 'achievementCumulativeBase'
