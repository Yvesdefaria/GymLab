// F148.3: ¿esta instalación tiene datos del usuario? Decide la cohorte de cuentas (C1):
// sin datos → `new` (login primero); con datos → `legacy` (app normal, login en «Más»).
// Solo mira datos del usuario: el catálogo sembrado (ejercicios, rutinas < CUSTOM_ID_BASE,
// papers, guías, suplementos de la semilla) y las tablas derivadas de los entrenos
// (prs, achievementClaims) nunca cuentan. Las claves del dispositivo en `meta`
// (idioma, tema, seed, tours) tampoco.
import { SUPPLEMENT_SEED } from './supplements'

export type AccountCohort = 'new' | 'legacy'

// Valores del perfil que crea `profileRepo.ensure()`; distintos = perfil editado.
export const DEFAULT_PROFILE_NAME = 'Atleta'
export const DEFAULT_WEEKLY_GOAL = 3

// Tablas donde una sola fila ya es un dato del usuario.
export const USER_DATA_TABLES = [
  'workouts',
  'dailySteps',
  'bodyWeight',
  'bodyMeasurements',
  'skinfolds',
  'mealEntries',
  'foods',
  'progressPhotos',
  'sessionJournals',
  'exerciseNotes',
  'benchmarkResults',
  'periodizationPlans',
  'workoutTemplates',
  'posts',
] as const
export type UserDataTable = (typeof USER_DATA_TABLES)[number]

// Claves de `meta` que escribe el usuario (onboarding, avatar, metas de pasos).
export const USER_META_KEYS = [
  'onboardingDone',
  'onboardingAnswers',
  'avatarUri',
  'stepsGoal',
  'strideLengthCm',
] as const

// Clave del dispositivo (nunca sincroniza, C3) donde se guarda la cohorte una sola vez.
export const ACCOUNT_COHORT_META_KEY = 'accountCohort'

export interface StoredCohort {
  cohort: AccountCohort
  decidedAt: string
  appVersion: string
}

// Conteos baratos; nunca filas completas.
export interface UserDataSnapshot {
  userRowCounts: Record<UserDataTable, number>
  customRoutines: number
  activeProgram: boolean
  supplements: number
  profile: { displayName: string; weeklyGoal: number } | null
  userMetaKeys: string[]
}

export const emptySnapshot = (): UserDataSnapshot => ({
  userRowCounts: Object.fromEntries(USER_DATA_TABLES.map((t) => [t, 0])) as Record<
    UserDataTable,
    number
  >,
  customRoutines: 0,
  activeProgram: false,
  supplements: 0,
  profile: null,
  userMetaKeys: [],
})

const isProfileEdited = (profile: UserDataSnapshot['profile']): boolean =>
  profile !== null &&
  (profile.displayName !== DEFAULT_PROFILE_NAME || profile.weeklyGoal !== DEFAULT_WEEKLY_GOAL)

export const hasUserData = (s: UserDataSnapshot): boolean =>
  USER_DATA_TABLES.some((t) => s.userRowCounts[t] > 0) ||
  s.customRoutines > 0 ||
  s.activeProgram ||
  s.supplements > SUPPLEMENT_SEED.length ||
  isProfileEdited(s.profile) ||
  s.userMetaKeys.length > 0

export const classifyCohort = (s: UserDataSnapshot): AccountCohort =>
  hasUserData(s) ? 'legacy' : 'new'

const isCohort = (v: unknown): v is AccountCohort => v === 'new' || v === 'legacy'

// Lee la cohorte guardada; cualquier forma inválida cuenta como ausente.
export const parseStoredCohort = (raw: string | undefined): StoredCohort | null => {
  if (raw === undefined) return null
  try {
    const v = JSON.parse(raw) as Partial<StoredCohort>
    if (isCohort(v.cohort) && typeof v.decidedAt === 'string' && typeof v.appVersion === 'string') {
      return { cohort: v.cohort, decidedAt: v.decidedAt, appVersion: v.appVersion }
    }
  } catch {
    // JSON corrupto: se trata como ausente y se vuelve a decidir.
  }
  return null
}
