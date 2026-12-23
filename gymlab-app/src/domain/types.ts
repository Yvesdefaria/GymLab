// Tipos de dominio compartidos por toda la app: entrenamientos, rutinas, cuerpo, perfil, papers y posts sociales.
// El vocabulario del catálogo (músculo/equipo/categoría) se deriva de domain/catalog.ts
// para que el tipo y las opciones de UI no puedan divergir.
import { CATEGORY_OPTIONS, EQUIPMENT_OPTIONS, LEVELS, MUSCLE_GROUPS, MUSCLE_ZONE_BY_GROUP, OBJECTIVES } from './catalog'
import type { MuscleSlug } from './muscleMap'
import type { Mesocycle } from './periodization'

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number]

export type MuscleZone = (typeof MUSCLE_ZONE_BY_GROUP)[MuscleGroup][number]

export type Equipment = (typeof EQUIPMENT_OPTIONS)[number]

export type Objective = (typeof OBJECTIVES)[number]

export type Level = (typeof LEVELS)[number]

export type FatigueLevel = 'fresh' | 'warm' | 'fatigued' | 'sore'

export type ExerciseCategory = (typeof CATEGORY_OPTIONS)[number]

export interface Exercise {
  id: number
  slug: string
  name: string
  muscleGroup: MuscleGroup
  // Zonas específicas que trabaja (p. ej. ['pierna:cuadriceps','pierna:femoral']).
  // Opcional: un ejercicio sin zonas no aparece al filtrar por zona específica.
  muscleZones?: MuscleZone[]
  // Pesos por músculo del mapa anatómico: 1 = motor principal (varios en un compuesto),
  // 0.4 = asistencia real, 0 = no lo trabaja aunque el nombre lo sugiera.
  // Opcional: sin este campo se usa la semilla de free-exercise-db y, si no hay, el grupo.
  muscles?: Partial<Record<MuscleSlug, number>>
  // Equipamiento que el ejercicio exige. Es un CONJUNTO: un press de banca necesita barra Y banco.
  // Todo ejercicio declara al menos un implemento (no se admite lista vacía).
  equipment: Equipment[]
  instructions: string
  imageUrls?: string[]
  externalId?: string
  category?: ExerciseCategory
  // Pasos detallados de ejecución para la ficha (lista numerada con tips/warnings).
  detailedSteps?: ExerciseStep[]
}

// Paso de ejecución de un ejercicio: número ordinal, instrucción y avisos opcionales.
export interface ExerciseStep {
  step: number
  instruction: string
  tip?: string
  warning?: string
}

export interface Routine {
  id: number
  slug: string
  title: string
  objective: Objective
  level: Level
  description: string
  daysCount: number
  isCustom?: boolean
  // Foto local de la rutina (/images/routines/<slug>.jpg); las custom no la tienen.
  imageUrl?: string
  // Id de la rutina predefinida origen (para clonar). No indexado; badge lo resuelve en memoria.
  basedOnId?: number
  // Origen del título automático: 'plan' (generado por el planificador) o 'source'
  // (clon/predefinida). Ausente = título escrito por el usuario, no se traduce.
  titleAuto?: 'plan' | 'source'
  uid?: string
  updatedAt?: string
}

export interface RoutineDay {
  id: number
  routineId: number
  dayIndex: number
  name: string
  // Día del seed que originó este día al clonar una predefinida (para localizar el nombre).
  basedOnDayId?: number
  // Origen del nombre automático: 'day' ("Día N") o 'source' (día del seed).
  // Ausente = nombre escrito por el usuario, no se traduce.
  nameAuto?: 'day' | 'source'
  uid?: string
  updatedAt?: string
}

export interface RoutineItem {
  id: number
  routineDayId: number
  exerciseId: number
  targetSets: number
  targetReps: number
  restSec: number
  order: number
  supersetGroup?: string
  notes?: string
  uid?: string
  updatedAt?: string
}

export interface Workout {
  id: number
  startedAt: string
  finishedAt: string | null
  routineId: number | null
  routineDayId: number | null
  // F148.5 (d): solo si la rutina es del catálogo (C2): identidad entre dispositivos.
  routineSlug?: string
  dayIndex?: number
  localDate: string
  notes: string
  // LEGACY read-only: cache de volumen de filas viejas o seeds de e2e. Las escrituras
  // nuevas no lo llenan; `volumeOf` prefiere siempre el volumen derivado de las series.
  totalVolume?: number
  // Reparto muscular congelado al terminar: exerciseId -> pesos. Evita que corregir el
  // catálogo (auditoría de músculos) reescriba el color de entrenos ya registrados.
  // Sin snapshot se resuelve en vivo con el catálogo actual; no necesita migración porque
  // Dexie no indexa propiedades del objeto.
  muscleSnapshot?: Record<number, Partial<Record<MuscleSlug, number>>>
  // Plan congelado al terminar (F155.3): exerciseId -> series y reps objetivo. El
  // veredicto del resumen juzga contra este plan, no contra la rutina que se edite después.
  planSnapshot?: Record<number, { sets: number; reps: number }>
  uid?: string
  updatedAt?: string
}

// Una serie registrada dentro de una sesión (peso, repeticiones y marcadores opcionales RPE/RIR).
export interface WorkoutSet {
  id: number
  workoutId: number
  exerciseId: number
  setNumber: number
  weightKg: number
  reps: number
  completed: boolean
  createdAt: string
  rpe?: number
  rir?: number
  isWarmup?: boolean
  supersetGroup?: string
  durationSeconds?: number
  distanceMeters?: number
  uid?: string
  updatedAt?: string
}

// Registro diario de peso corporal.
export interface BodyWeightEntry {
  id: number
  localDate: string
  weightKg: number
  note?: string
  createdAt: string
  uid?: string
  updatedAt?: string
}

export type BodyZoneGroup = 'tronco' | 'brazos' | 'piernas'

export type BodyZone =
  | 'cuello'
  | 'hombros'
  | 'pecho'
  | 'cintura'
  | 'abdomen'
  | 'caderas'
  | 'biceps_izq'
  | 'biceps_der'
  | 'antebrazo_izq'
  | 'antebrazo_der'
  | 'muneca_izq'
  | 'muneca_der'
  | 'muslo_izq'
  | 'muslo_der'
  | 'pantorrilla_izq'
  | 'pantorrilla_der'
  | 'tobillo_izq'
  | 'tobillo_der'

// Registro de medidas por zonas corporales (solo las zonas medidas ese día, en cm).
export interface BodyMeasurementEntry {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  localDate: string
  values: Partial<Record<BodyZone, number>>
  createdAt: string
}

export type Sex = 'male' | 'female'

export type SkinfoldSite =
  | 'triceps'
  | 'subescapular'
  | 'suprailiaco'
  | 'abdominal'
  | 'muslo'
  | 'pectoral'
  | 'axilar'

// Registro de pliegues cutáneos con los datos necesarios para Jackson-Pollock (sexo, edad y peso opcional).
export interface SkinfoldEntry {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  localDate: string
  sex: Sex
  age: number
  weightKg: number | null
  sites: Partial<Record<SkinfoldSite, number>>
  createdAt: string
}

export interface ExerciseNote {
  exerciseId: number
  note: string
  updatedAt: string
}

// Registro de bitácora post-entreno: energía, sueño, ánimo y dolor tras cada sesión.
export interface SessionJournalEntry {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  workoutId: number
  energy: 1 | 2 | 3 | 4 | 5
  sleep: 1 | 2 | 3 | 4 | 5
  mood: 1 | 2 | 3 | 4 | 5
  soreness: 1 | 2 | 3 | 4 | 5
  createdAt: string
}

// Resultado de un test de benchmark: fuerza máxima estimada en ejercicios compuestos.
export interface BenchmarkResult {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  exercise: 'sentadilla' | 'banca' | 'peso_muerto' | 'press_militar'
  weightKg: number
  reps: number
  e1rm: number
  bodyWeightKg?: number
  testedAt: string
}

// Alimento con información nutricional por 100g.
export interface FoodItem {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  name: string
  foodKey: string
  kcal: number
  proteinG: number
  carbsG: number
  fatG: number
  category: 'proteina' | 'carbohidrato' | 'grasa' | 'verdura' | 'fruta' | 'lacteo' | 'cereal' | 'bebida' | 'otro'
  baseGrams?: number
  raw?: boolean
}

// Entrada de comida: un alimento dentro de una comida del día.
export interface MealFoodEntry {
  foodId: number
  foodKey: string
  grams: number
  kcal: number
  proteinG: number
  carbsG: number
  fatG: number
}

// Comida del día: desayuno, almuerzo, cena, snack.
export type MealType = 'desayuno' | 'almuerzo' | 'cena' | 'snack'

// Registro de comida diaria.
export interface MealEntry {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  localDate: string
  mealType: MealType
  items: MealFoodEntry[]
  note?: string
  createdAt: string
}

// Suplemento: tracking de suplementos comunes con dosis y frecuencia.
export interface SupplementEntry {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  name: string
  dose: string
  frequency: 'diario' | 'pre_entreno' | 'post_entreno' | 'semanal'
  timeOfDay?: string
  active: boolean
  createdAt: string
  lastCheckedAt?: string
}

// Fuente de los pasos registrados: manual (PWA/dev) o sensores nativos (F84c).
export type StepSource = 'manual' | 'phone' | 'watch'

// Registro diario de pasos: una fila por día (localDate única, upsert por fecha).
export interface DailyStepsEntry {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  localDate: string
  steps: number
  distanceKm: number
  calories: number
  source: StepSource
  syncedAt: string
}

export interface Paper {
  id: number
  slug: string
  title: string
  authors: string
  year: number
  topic: string
  summary: string
  keyPoints: string[]
  sourceUrl: string
  doi: string
}

export type GuideCategory =
  | 'entrenamiento'
  | 'nutricion'
  | 'dietas'
  | 'suplementos'
  | 'mujer'
  | 'recuperacion'
  | 'leyenda'

export interface GuideSection {
  title: string
  content: string
  bullets?: string[]
}

export interface Guide {
  id: number
  slug: string
  category: GuideCategory
  title: string
  summary: string
  keyPoints: string[]
  sections?: GuideSection[]
  sourceUrl: string
}

export interface Profile {
  id: number
  displayName: string
  weeklyGoal: number
  createdAt: string
  userId: string
  uid?: string
  updatedAt?: string
}

/** weekdays: 0=Sun … 6=Sat matching JS getDay(); maps to routine dayIndex in cycle order */
export interface ActiveProgram {
  id: number
  routineId: number
  // F148.5 (d): solo si la rutina es del catálogo (C2).
  routineSlug?: string
  startDate: string
  weekdays: number[]
  createdAt: string
  // F150 U2: marca de edición para C7 (las filas viejas la reciben en v25).
  updatedAt?: string
  deloadActive?: boolean
  deloadUntil?: string | null
  // Cada X semanas se sugiere una deload programada (periodización automática).
  deloadWeek?: number
}

export interface VolumeSet {
  weightKg: number
  reps: number
}

// Récord personal: mejor peso levantado por ejercicio y cantidad de repeticiones.
// Se persiste el hecho (peso, reps, fecha); `estimated1RM` se deriva al leer y solo
// existe para la UI. La clave lógica es [exerciseId + reps], no el ejercicio solo.
export interface PRRecord {
  id?: number
  exerciseId: number
  weightKg: number
  reps: number
  date: string
  estimated1RM: number
  uid?: string
  updatedAt?: string
}

// Fila persistida: el récord es el hecho; la estimación no se guarda.
export type PRRow = Omit<PRRecord, 'estimated1RM'>

// Alias de ejercicios: resuelve una renumeración del catálogo sin romper el historial.
// Append-only: `from` no se edita ni se reutiliza.
export interface ExerciseAliasRow {
  from: number
  to: number
  reason?: string
  createdAt: string
}

// Resultado del cálculo de rachas de entrenamiento.
export interface StreakResult {
  currentStreak: number
  longestStreak: number
  lastWorkoutDate: string | null
}

export interface MetaRow {
  key: string
  value: string
  // F150 U2: solo las claves sincronizadas llevan marca de edición (C3/C7).
  updatedAt?: string
}

/** Social stubs — local-first; remoteId/syncedAt for future Supabase */
export interface SocialProfile {
  id: string
  handle: string
  displayName: string
  avatarUrl: string | null
  bio: string
  createdAt: string
  remoteId: string | null
  syncedAt: string | null
}

export type PostType = 'workout' | 'photo' | 'text'
export type PostVisibility = 'private' | 'friends' | 'public'

export interface Post {
  id: string
  authorId: string
  type: PostType
  workoutId: number | null
  caption: string
  mediaIds: string[]
  visibility: PostVisibility
  createdAt: string
  remoteId: string | null
  syncedAt: string | null
}

export interface PostMedia {
  id: string
  localUri: string
  mimeType: string
  width: number | null
  height: number | null
  createdAt: string
  remoteId: string | null
  syncedAt: string | null
}

// Foto de progreso corporal (frente/lateral/espalda).
export interface ProgressPhotoEntry {
  id: number
  localDate: string
  frontUri: string | null
  sideUri: string | null
  backUri: string | null
  note?: string
  createdAt: string
}

// Templates de sesión rápida (custom del usuario).
export interface WorkoutTemplate {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  name: string
  description: string
  category: 'express' | 'stretch' | 'mobility'
  totalMinutes: number
  exercises: { name: string; description: string; durationSeconds: number; isWarmup?: boolean }[]
  isBuiltIn: boolean
  createdAt: string
}

// Plan de periodización guardado en Dexie.
export interface PeriodizationPlanRow {
  // F148.5 (b): identidad de sync (v23); opcionales porque las filas viejas los reciben al migrar.
  uid?: string
  updatedAt?: string
  id: number
  name: string
  startDate: string
  mesocycles: Mesocycle[]
  isActive: boolean
  createdAt: string
}

// Claim durable de un logro (F158): una instancia ganada por ciclo/racha.
// `claimKey` es la clave natural determinista (achievementId:cycleKey) y es la
// unicidad local y el futuro contrato del backend; `uid` es la identidad de sync.
export interface AchievementClaimRow {
  id: number
  uid: string
  achievementId: string
  claimKey: string
  cycleKey: string
  earnedLocalDate: string
  criteriaVersion: string
  createdAt: string
  updatedAt: string
}
