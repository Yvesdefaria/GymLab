// F148.5 (f): `meta` partida en dos listas explícitas (C3). Solo viaja con la cuenta lo
// que está en SYNCED_META_KEYS; una clave nueva no sincroniza hasta que alguien la agregue
// acá (lo exige tests/unit/domain/cuenta/metaKeys.test.ts). Ante la duda, dispositivo: ahí no se
// pierde nada. Incluye el puntero del plan activo (C8) desde F150 U2.
//
// Fase 160 T6 (S6, 07a §2 D3): registro único de las 34 claves de `meta` (META_KEYS +
// META_KEY_POLICY). Los dueños referencian estas constantes; ningún literal de clave vive
// fuera de este módulo (lo exige el guard de tests/unit/domain/cuenta/metaKeys.test.ts).

export const META_KEYS = {
  // Datos del usuario: viajan con la cuenta.
  profileName: 'profileName',
  heightCm: 'heightCm',
  bodySex: 'bodySex',
  birthDate: 'birthDate',
  stepsGoal: 'stepsGoal',
  strideLengthCm: 'strideLengthCm',
  onboardingAnswers: 'onboardingAnswers',
  onboardingDone: 'onboardingDone',
  exerciseFavorites: 'exerciseFavorites',
  routineFavorites: 'routineFavorites',
  // F150 U2 (C8): puntero único al plan de periodización activo; `isActive` se deriva.
  'periodization.activeUid': 'periodization.activeUid',
  // Del dispositivo: nunca viajan.
  settings: 'settings',
  theme: 'theme',
  palette: 'palette',
  seedVersion: 'seedVersion',
  accountCohort: 'accountCohort',
  tourDone: 'tourDone',
  tourPending: 'tourPending',
  sectionTipsSeen: 'sectionTipsSeen',
  notificationLastChecked: 'notificationLastChecked',
  healthLastSyncAt: 'healthLastSyncAt',
  healthBackgroundPrompt: 'healthBackgroundPrompt',
  healthPermissionAskedAt: 'healthPermissionAskedAt',
  wearableConnected: 'wearableConnected',
  wearableLastSyncAt: 'wearableLastSyncAt',
  wearableLastSyncByType: 'wearableLastSyncByType',
  exerciseRecents: 'exerciseRecents',
  avatarUri: 'avatarUri',
  migrationV23Dropped: 'migrationV23Dropped',
  migrationV23Unresolved: 'migrationV23Unresolved',
  // Logros legacy/bootstrap: los logros viajan por `achievementClaims` (claimKey).
  unlockedAchievements: 'unlockedAchievements',
  achievementCounts: 'achievementCounts',
  collectibles: 'collectibles',
  // F150 U7 (S13): contadores de logros de la cuenta (bases, activación y premios).
  achievementClaimsActivatedAt: 'achievementClaimsActivatedAt',
  achievementCumulativeBase: 'achievementCumulativeBase',
  achievementPolicyActivation: 'achievementPolicyActivation',
  achievementPrBase: 'achievementPrBase',
} as const

export type MetaKey = keyof typeof META_KEYS

// Constante exportada para referenciar la clave con punto sin repetir el literal fuera
// del registro (el guard de literales solo permite este archivo).
export const PERIODIZATION_ACTIVE_UID_META_KEY: MetaKey = 'periodization.activeUid'

export interface MetaKeyPolicy {
  // 'synced': viaja con la cuenta; 'device': nunca viaja (C3).
  readonly scope: 'synced' | 'device'
  // Preferencia del dispositivo que pasa a la base de una cuenta la primera vez que se
  // abre (plan del motor de identidad, Task 1).
  readonly carried: boolean
  // Clave que escribe el usuario (onboarding, avatar, metas de pasos): cuenta como señal
  // de datos del usuario en la cohorte de cuentas (F148.3).
  readonly userDataSignal: boolean
}

// El orden de las claves es el histórico de los exports (sincronizadas y después del
// dispositivo) para que las listas derivadas conserven el mismo orden.
export const META_KEY_POLICY = {
  profileName: { scope: 'synced', carried: false, userDataSignal: false },
  heightCm: { scope: 'synced', carried: false, userDataSignal: false },
  bodySex: { scope: 'synced', carried: false, userDataSignal: false },
  birthDate: { scope: 'synced', carried: false, userDataSignal: false },
  stepsGoal: { scope: 'synced', carried: false, userDataSignal: true },
  strideLengthCm: { scope: 'synced', carried: false, userDataSignal: true },
  onboardingAnswers: { scope: 'synced', carried: false, userDataSignal: true },
  onboardingDone: { scope: 'synced', carried: false, userDataSignal: true },
  exerciseFavorites: { scope: 'synced', carried: false, userDataSignal: false },
  routineFavorites: { scope: 'synced', carried: false, userDataSignal: false },
  'periodization.activeUid': { scope: 'synced', carried: false, userDataSignal: false },
  achievementClaimsActivatedAt: { scope: 'synced', carried: false, userDataSignal: false },
  achievementCumulativeBase: { scope: 'synced', carried: false, userDataSignal: false },
  achievementPolicyActivation: { scope: 'synced', carried: false, userDataSignal: false },
  achievementPrBase: { scope: 'synced', carried: false, userDataSignal: false },
  settings: { scope: 'device', carried: true, userDataSignal: false },
  theme: { scope: 'device', carried: true, userDataSignal: false },
  palette: { scope: 'device', carried: true, userDataSignal: false },
  seedVersion: { scope: 'device', carried: false, userDataSignal: false },
  accountCohort: { scope: 'device', carried: false, userDataSignal: false },
  tourDone: { scope: 'device', carried: true, userDataSignal: false },
  tourPending: { scope: 'device', carried: true, userDataSignal: false },
  sectionTipsSeen: { scope: 'device', carried: true, userDataSignal: false },
  notificationLastChecked: { scope: 'device', carried: false, userDataSignal: false },
  healthLastSyncAt: { scope: 'device', carried: false, userDataSignal: false },
  healthBackgroundPrompt: { scope: 'device', carried: true, userDataSignal: false },
  healthPermissionAskedAt: { scope: 'device', carried: true, userDataSignal: false },
  wearableConnected: { scope: 'device', carried: true, userDataSignal: false },
  wearableLastSyncAt: { scope: 'device', carried: false, userDataSignal: false },
  wearableLastSyncByType: { scope: 'device', carried: false, userDataSignal: false },
  exerciseRecents: { scope: 'device', carried: false, userDataSignal: false },
  // Foto: como las fotos de progreso, no sube por ahora (decisión del usuario).
  avatarUri: { scope: 'device', carried: false, userDataSignal: true },
  // Contadores de la migración v23 (diagnóstico local).
  migrationV23Dropped: { scope: 'device', carried: false, userDataSignal: false },
  migrationV23Unresolved: { scope: 'device', carried: false, userDataSignal: false },
  unlockedAchievements: { scope: 'device', carried: false, userDataSignal: false },
  achievementCounts: { scope: 'device', carried: false, userDataSignal: false },
  collectibles: { scope: 'device', carried: false, userDataSignal: false },
} as const satisfies Record<MetaKey, MetaKeyPolicy>

const META_KEY_NAMES = Object.keys(META_KEY_POLICY) as MetaKey[]

const keysWhere = (predicate: (policy: MetaKeyPolicy) => boolean): readonly MetaKey[] =>
  META_KEY_NAMES.filter((key) => predicate(META_KEY_POLICY[key]))

// Datos del usuario: viajan con la cuenta.
export const SYNCED_META_KEYS = keysWhere((p) => p.scope === 'synced')

// Del dispositivo: nunca viajan.
export const DEVICE_META_KEYS = keysWhere((p) => p.scope === 'device')

// Preferencias del dispositivo que pasan a la base de una cuenta la primera vez que se abre
// (plan del motor de identidad, Task 1). No incluye claves que describen los datos de la
// base anónima: el seed, la cohorte, el cursor de salud (`healthLastSyncAt` haría que la
// cuenta no importe esos pasos), los contadores de migración ni los logros legacy.
export const CARRIED_DEVICE_META_KEYS = keysWhere((p) => p.carried)

// Claves de `meta` que escribe el usuario (onboarding, avatar, metas de pasos): señal de
// datos del usuario para la cohorte de cuentas (F148.3).
export const USER_DATA_META_KEYS = keysWhere((p) => p.userDataSignal)

const SYNCED = new Set<string>(SYNCED_META_KEYS)

export const isSyncedMetaKey = (key: string): boolean => SYNCED.has(key)

// F148.7 (Q2): una clave de meta es dato del usuario si viaja con la cuenta o si la
// política la marca como señal de datos del usuario (p. ej. avatar). Las preferencias
// del dispositivo (settings, tema, tour) no se bloquean en solo lectura.
const USER_DATA_SIGNAL = new Set<string>(USER_DATA_META_KEYS)

export const isUserDataMetaKey = (key: string): boolean =>
  SYNCED.has(key) || USER_DATA_SIGNAL.has(key)
