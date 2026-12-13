// Schema Dexie de GymLab (F144.7): tablas tipadas, versión de seed y tablas de sync.
// Solo los repositorios importan la base; la UI nunca la toca.
import Dexie, { type EntityTable, type Table } from 'dexie'
import { ORIGINAL_SYNC_TABLES } from '@/domain/syncableTables'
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
}

// Tablas que mantienen identidad estable y timestamp para el sync (F133).
// Fuente única en el dominio (F148.5 b); la usan las migraciones históricas v18/v21.
export const SYNC_TABLES = ORIGINAL_SYNC_TABLES

// F148.4: el nombre depende de la cuenta activa (dbNameFor); sin cuenta, 'GymLabDB'.
export const createDb = (name: string = ANON_DB_NAME): GymLabDB => new Dexie(name) as GymLabDB

// Versión del seed: al cambiarla, reseeder vuelve a sembrar catálogo y rutinas.
export const SEED_VERSION = '34'
