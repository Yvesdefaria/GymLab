// F148.5 (f): `meta` partida en dos listas explícitas (C3). Solo viaja con la cuenta lo
// que está en SYNCED_META_KEYS; una clave nueva no sincroniza hasta que alguien la agregue
// acá (lo exige tests/unit/domain/cuenta/metaKeys.test.ts). Ante la duda, dispositivo: ahí no se
// pierde nada. El puntero del plan activo (C8) se sumará cuando exista.

// Datos del usuario: viajan con la cuenta.
export const SYNCED_META_KEYS = [
  'profileName',
  'heightCm',
  'bodySex',
  'birthDate',
  'stepsGoal',
  'strideLengthCm',
  'onboardingAnswers',
  'onboardingDone',
  'exerciseFavorites',
  'routineFavorites',
] as const

// Del dispositivo: nunca viajan.
export const DEVICE_META_KEYS = [
  // Idioma, unidades, preferencias y consentimiento de telemetría (C10) van juntos acá.
  'settings',
  'theme',
  'palette',
  'seedVersion',
  'accountCohort',
  'tourDone',
  'tourPending',
  'sectionTipsSeen',
  'notificationLastChecked',
  'healthLastSyncAt',
  'healthBackgroundPrompt',
  'healthPermissionAskedAt',
  'exerciseRecents',
  // Foto: como las fotos de progreso, no sube por ahora (decisión del usuario).
  'avatarUri',
  // Contadores de la migración v23 (diagnóstico local).
  'migrationV23Dropped',
  'migrationV23Unresolved',
  // Logros legacy/bootstrap: los logros viajan por `achievementClaims` (claimKey).
  'unlockedAchievements',
  'achievementCounts',
  'collectibles',
  'achievementClaimsActivatedAt',
  'achievementCumulativeBase',
  'achievementPolicyActivation',
  'achievementPrBase',
] as const

// Preferencias del dispositivo que pasan a la base de una cuenta la primera vez que se abre
// (plan del motor de identidad, Task 1). No incluye claves que describen los datos de la
// base anónima: el seed, la cohorte, el cursor de salud (`healthLastSyncAt` haría que la
// cuenta no importe esos pasos), los contadores de migración ni los logros legacy.
export const CARRIED_DEVICE_META_KEYS = [
  'settings',
  'theme',
  'palette',
  'tourDone',
  'tourPending',
  'sectionTipsSeen',
  'healthBackgroundPrompt',
  'healthPermissionAskedAt',
] as const

const SYNCED = new Set<string>(SYNCED_META_KEYS)

export const isSyncedMetaKey = (key: string): boolean => SYNCED.has(key)
