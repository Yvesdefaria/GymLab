// Schema Dexie de GymLab (F144.7): tablas tipadas, versión de seed y tablas de sync.
// Solo los repositorios importan la base; la UI nunca la toca.
import Dexie, { type DexieOptions, type EntityTable, type Table } from 'dexie'
import { ORIGINAL_SYNC_TABLES } from '@/domain/syncableTables'
import type { TableName } from '@/domain/tableRegistry'
import type {
  SyncCursorRow,
  SyncOutboxRow,
  SyncStateRow,
  SyncStateTableName,
  SyncTombstoneRow,
} from '@/domain/sync'
import { ANON_DB_NAME } from '@/domain/accountDb'
import type {
  Exercise,
  Routine,
  RoutineDay,
  RoutineItem,
  Workout,
  WorkoutSet,
  Paper,
  Profile,
  PRRow,
  ExerciseAliasRow,
  Guide,
  ActiveProgram,
  MetaRow,
  SocialProfile,
  Post,
  PostMedia,
  BodyWeightEntry,
  DailyStepsEntry,
  ExerciseNote,
  BodyMeasurementEntry,
  SkinfoldEntry,
  SessionJournalEntry,
  BenchmarkResult,
  FoodItem,
  MealEntry,
  SupplementEntry,
  ProgressPhotoEntry,
  WorkoutTemplate,
  PeriodizationPlanRow,
  AchievementClaimRow,
} from '@/domain/types'
import type {
  WearableDayRecord,
  WearableSessionRecord,
  WorkoutHeartRateRecord,
} from '@/domain/wearables'

export type GymLabDB = Dexie & {
  exercises: EntityTable<Exercise, 'id'>
  routines: EntityTable<Routine, 'id'>
  routineDays: EntityTable<RoutineDay, 'id'>
  routineItems: EntityTable<RoutineItem, 'id'>
  workouts: EntityTable<Workout, 'id'>
  workoutSets: EntityTable<WorkoutSet, 'id'>
  papers: EntityTable<Paper, 'id'>
  guides: EntityTable<Guide, 'id'>
  profile: EntityTable<Profile, 'id'>
  activeProgram: EntityTable<ActiveProgram, 'id'>
  prs: Table<PRRow, number>
  exerciseAlias: EntityTable<ExerciseAliasRow, 'from'>
  meta: EntityTable<MetaRow, 'key'>
  socialProfiles: EntityTable<SocialProfile, 'id'>
  posts: EntityTable<Post, 'id'>
  postMedia: EntityTable<PostMedia, 'id'>
  bodyWeight: EntityTable<BodyWeightEntry, 'id'>
  dailySteps: EntityTable<DailyStepsEntry, 'id'>
  exerciseNotes: EntityTable<ExerciseNote, 'exerciseId'>
  bodyMeasurements: EntityTable<BodyMeasurementEntry, 'id'>
  skinfolds: EntityTable<SkinfoldEntry, 'id'>
  sessionJournals: EntityTable<SessionJournalEntry, 'id'>
  benchmarkResults: EntityTable<BenchmarkResult, 'id'>
  foods: EntityTable<FoodItem, 'id'>
  mealEntries: EntityTable<MealEntry, 'id'>
  supplements: EntityTable<SupplementEntry, 'id'>
  progressPhotos: EntityTable<ProgressPhotoEntry, 'id'>
  workoutTemplates: EntityTable<WorkoutTemplate, 'id'>
  periodizationPlans: EntityTable<PeriodizationPlanRow, 'id'>
  achievementClaims: EntityTable<AchievementClaimRow, 'id'>
  // Fase 161 T4 (v27): datos de salud del dispositivo + copia, fuera de Supabase.
  wearableDays: EntityTable<WearableDayRecord, 'id'>
  wearableSessions: EntityTable<WearableSessionRecord, 'id'>
  workoutHeartRates: EntityTable<WorkoutHeartRateRecord, 'id'>
  syncOutbox: Table<SyncOutboxRow, number>
  syncTombstones: Table<SyncTombstoneRow, [string, string]>
  syncCursors: Table<SyncCursorRow, string>
  syncState: Table<SyncStateRow, string>
}

// Fase 160 T5: el tipo de GymLabDB y el registro de tablas deben cubrirse exactamente.
// Si una tabla se agrega a GymLabDB sin registrarla en TABLE_POLICY (o al revés), este
// tipo deja de satisfacer `true` y `tsc -b` falla.
type SchemaTableName = Exclude<keyof GymLabDB, keyof Dexie | SyncStateTableName>
type Assert<T extends true> = T
export type SchemaMatchesTableRegistry = Assert<
  [SchemaTableName] extends [TableName]
    ? [TableName] extends [SchemaTableName]
      ? true
      : false
    : false
>

// Tablas que mantienen identidad estable y timestamp para el sync (F133).
// Fuente única en el dominio (F148.5 b); la usan las migraciones históricas v18/v21.
export const SYNC_TABLES = ORIGINAL_SYNC_TABLES

// F148.4: el nombre depende de la cuenta activa (dbNameFor); sin cuenta, 'GymLabDB'.
export const createDb = (name: string = ANON_DB_NAME, options?: DexieOptions): GymLabDB =>
  new Dexie(name, options) as GymLabDB

// Versión del seed: al cambiarla, reseeder vuelve a sembrar catálogo y rutinas.
export const SEED_VERSION = '34'
