// Contratos (interfaces) de la capa de datos: definen qué puede hacer la UI sin
// acoplarse a IndexedDB. Cada interface tendrá su implementación Dexie en ./dexie.
import type {
  Exercise,
  Routine,
  RoutineDay,
  RoutineItem,
  Workout,
  WorkoutSet,
  Paper,
  Profile,
  PRRecord,
  Guide,
  ActiveProgram,
  SocialProfile,
  Post,
  PostMedia,
  BodyWeightEntry,
  ExerciseNote,
  BodyMeasurementEntry,
  SkinfoldEntry,
  SessionJournalEntry,
  WorkoutTemplate,
  BodyZone,
  Sex,
  BenchmarkResult,
  SkinfoldSite,
  MealEntry,
  SupplementEntry,
  PeriodizationPlanRow,
  ProgressPhotoEntry,
  AchievementClaimRow,
  MetaRow,
} from '@/domain/types'
import type { AchievementClaimCandidate } from '@/domain/achievementClaims'
import type { AuthSession, SendMagicLinkOptions } from '@/domain/auth'
import type { MetaKey } from '@/domain/metaKeys'
import type { RoutineDraft, RoutineDayDraft, RoutineItemDraft } from '@/domain/routineDraftPayload'

// El payload de rutinas vive en domain (F144.4); se re-exporta para no romper a
// los consumidores que ya lo importan desde la capa de datos.
export type { RoutineDraft, RoutineDayDraft, RoutineItemDraft }

// Consultas de catálogo de ejercicios (seed + catálogo ampliado).
export interface ExerciseRepository {
  getAll(): Promise<Exercise[]>
  getBySlug(slug: string): Promise<Exercise | undefined>
  getById(id: number): Promise<Exercise | undefined>
  // Búsqueda por lote (una sola consulta) para enriquecer listas sin N+1.
  getByIds(ids: number[]): Promise<Exercise[]>
}

// CRUD de rutinas (catálogo + personalizadas) con sus días y ejercicios.
export interface RoutineRepository {
  getAll(): Promise<Routine[]>
  getBySlug(slug: string): Promise<Routine | undefined>
  getById(id: number): Promise<Routine | undefined>
  getDays(routineId: number): Promise<RoutineDay[]>
  getItems(routineDayId: number): Promise<RoutineItem[]>
  // Lecturas completas en UNA query por tabla (F120/PLAN-1): evitan el fan-out de
  // getDays/getItems por rutina cuando el consumidor necesita el árbol entero.
  getAllDays(): Promise<RoutineDay[]>
  getAllItems(): Promise<RoutineItem[]>
  // Total de ejercicios programados por rutina (suma de items de todos sus días).
  getExerciseCounts(): Promise<Record<number, number>>
  createRoutine(draft: RoutineDraft): Promise<number>
  updateRoutine(id: number, draft: RoutineDraft): Promise<void>
  deleteRoutine(id: number): Promise<void>
  reorderItems(routineDayId: number, itemIds: number[]): Promise<void>
  // Añade un ejercicio al final de un día (F98.3); devuelve el id del ítem creado.
  addItem(dayId: number, item: RoutineItemDraft): Promise<number>
  // Quita un ítem de rutina por id (undo del alta desde catálogo).
  removeItem(itemId: number): Promise<unknown>
}

// Histórico de entrenamientos (cabeceras de sesión).
export interface WorkoutRepository {
  getAll(): Promise<Workout[]>
  // Conteo liviano (Dexie count, sin clonar filas) para gates que solo evalúan «hay workouts».
  count(): Promise<number>
  getById(id: number): Promise<Workout | undefined>
  getMany(ids: number[]): Promise<Workout[]>
  // Workouts de un día concreto (índice localDate); el import CSV lo usa para deduplicar.
  getByDate(localDate: string): Promise<Workout[]>
  // Workouts con localDate posterior al cutoff (índice localDate), para ventanas temporales.
  getSinceDate(cutoff: string): Promise<Workout[]>
  create(workout: Omit<Workout, 'id'>): Promise<number>
  update(id: number, changes: Partial<Workout>): Promise<unknown>
  delete(id: number): Promise<unknown>
}

// Series guardadas por entrenamiento o ejercicio; getLastSets alimenta los marcadores de sesión.
export interface WorkoutSetRepository {
  getByWorkout(workoutId: number): Promise<WorkoutSet[]>
  getByExercise(exerciseId: number): Promise<WorkoutSet[]>
  getByWorkoutIds(ids: number[]): Promise<WorkoutSet[]>
  getAll(): Promise<WorkoutSet[]>
  // Series completadas para la capa única de logros (F144.5): el filtro vive en
  // data, no en el hook; toCollection().filter() evita materializar la tabla entera.
  getCompleted(): Promise<WorkoutSet[]>
  create(set: Omit<WorkoutSet, 'id'>): Promise<number>
  update(id: number, changes: Partial<WorkoutSet>): Promise<unknown>
  delete(id: number): Promise<unknown>
  // Borra todas las series de un workout de una vez (cascada del borrado de sesión, F98.6).
  deleteByWorkout(workoutId: number): Promise<unknown>
  getLastSets(exerciseIds: number[]): Promise<Map<number, { weightKg: number; reps: number }>>
}

// Papers de la biblioteca (fuentes reales con DOI).
export interface PaperRepository {
  getAll(): Promise<Paper[]>
  getBySlug(slug: string): Promise<Paper | undefined>
}

// Guías informativas de nutrición y entrenamiento.
export interface GuideRepository {
  getAll(): Promise<Guide[]>
  getBySlug(slug: string): Promise<Guide | undefined>
}

// Perfil único del usuario (fila fija id=1); ensure lo crea si no existe.
export interface ProfileRepository {
  get(): Promise<Profile | undefined>
  ensure(): Promise<Profile>
  update(changes: Partial<Profile>): Promise<unknown>
}

// Programa activo del usuario (una sola fila) y su estado de deload.
export interface ActiveProgramRepository {
  get(): Promise<ActiveProgram | undefined>
  set(program: Omit<ActiveProgram, 'id'>): Promise<number>
  setDeload(deloadActive: boolean, deloadUntil?: string | null): Promise<unknown>
  clear(): Promise<unknown>
}

// Pares clave/valor de metadatos internos (seed, ajustes, flags de logros).
export interface MetaRepository {
  get(key: MetaKey): Promise<MetaRow | undefined>
  set(key: MetaKey, value: string): Promise<unknown>
  // Variantes tipadas: guardan/leen JSON serializado, con fallback en error.
  getJson<T>(key: MetaKey, fallback: T): Promise<T>
  setJson<T>(key: MetaKey, value: T): Promise<unknown>
}

// Registro de récords personales por ejercicio y cantidad de repeticiones.
// La clave lógica es [exerciseId + reps]; `getByExercise` devuelve el mejor por e1RM
// para las tarjetas de "mejor marca".
export interface PRRepository {
  getAll(): Promise<PRRecord[]>
  getByExercise(exerciseId: number): Promise<PRRecord | undefined>
  getByExerciseAndReps(exerciseId: number, reps: number): Promise<PRRecord | undefined>
  // PRs con fecha dentro de [startedAt, finishedAt] (índice `date`, F120/S2).
  getInWindow(startedAt: string, finishedAt: string): Promise<PRRecord[]>
  upsert(pr: PRRecord): Promise<unknown>
  // Elimina todos los récords de un ejercicio (recompute tras borrado, F98.6).
  deleteByExercise(exerciseId: number): Promise<unknown>
}

// Perfiles y posts del feed social (muro entre usuarios).
export interface SocialRepository {
  getProfile(id: string): Promise<SocialProfile | undefined>
  upsertProfile(profile: SocialProfile): Promise<unknown>
  listPostsByAuthor(authorId: string): Promise<Post[]>
  createPost(post: Post): Promise<unknown>
  addMedia(media: PostMedia): Promise<unknown>
}

// Registro de peso corporal por fecha (una fila por día).
export interface BodyWeightRepository {
  getAll(): Promise<BodyWeightEntry[]>
  getByDate(localDate: string): Promise<BodyWeightEntry | undefined>
  upsert(entry: Pick<BodyWeightEntry, 'localDate' | 'weightKg'> & { note?: string }): Promise<number>
  delete(id: number): Promise<unknown>
}

// Medidas corporales por zona y fecha (una fila por día).
export interface BodyMeasurementRepository {
  getAll(): Promise<BodyMeasurementEntry[]>
  getByDate(localDate: string): Promise<BodyMeasurementEntry | undefined>
  upsert(entry: {
    localDate: string
    values: Partial<Record<BodyZone, number>>
  }): Promise<number>
  delete(id: number): Promise<unknown>
}

// Pliegues cutáneos por fecha, con sexo/edad/peso para cálculos de % graso.
export interface SkinfoldRepository {
  getAll(): Promise<SkinfoldEntry[]>
  getByDate(localDate: string): Promise<SkinfoldEntry | undefined>
  upsert(entry: {
    localDate: string
    sex: Sex
    age: number
    weightKg: number | null
    sites: Partial<Record<SkinfoldSite, number>>
  }): Promise<number>
  delete(id: number): Promise<unknown>
}

// Notas personales del usuario por ejercicio.
export interface ExerciseNoteRepository {
  getAll(): Promise<ExerciseNote[]>
  get(exerciseId: number): Promise<string>
  getByExerciseIds(exerciseIds: number[]): Promise<ExerciseNote[]>
  set(exerciseId: number, note: string): Promise<unknown>
}

// Bitácora post-entreno: una entrada por workout con energía, sueño, ánimo y dolor.
export interface SessionJournalRepository {
  getAll(): Promise<SessionJournalEntry[]>
  getByWorkout(workoutId: number): Promise<SessionJournalEntry | undefined>
  upsert(entry: {
    workoutId: number
    energy: 1 | 2 | 3 | 4 | 5
    sleep: 1 | 2 | 3 | 4 | 5
    mood: 1 | 2 | 3 | 4 | 5
    soreness: 1 | 2 | 3 | 4 | 5
  }): Promise<number>
  delete(workoutId: number): Promise<unknown>
}

// Templates de sesión rápida guardados por el usuario.
export interface WorkoutTemplateRepository {
  getAll(): Promise<WorkoutTemplate[]>
  getById(id: number): Promise<WorkoutTemplate | undefined>
  create(template: Omit<WorkoutTemplate, 'id' | 'createdAt'>): Promise<number>
  update(id: number, data: Partial<Omit<WorkoutTemplate, 'id' | 'createdAt'>>): Promise<void>
  delete(id: number): Promise<unknown>
}

// Benchmark tests: resultados de tests de fuerza predefinidos.
export interface BenchmarkRepository {
  getAll(): Promise<BenchmarkResult[]>
  getByExercise(exercise: BenchmarkResult['exercise']): Promise<BenchmarkResult[]>
  add(result: Omit<BenchmarkResult, 'id' | 'e1rm' | 'testedAt'>): Promise<number>
}

// Entradas de comida (registro diario de nutrición).
export interface MealRepository {
  getAll(): Promise<MealEntry[]>
  getByDate(localDate: string): Promise<MealEntry[]>
  add(meal: Omit<MealEntry, 'id' | 'createdAt'>): Promise<number>
  delete(id: number): Promise<unknown>
}

// Suplementos del usuario.
export interface SupplementRepository {
  getAll(): Promise<SupplementEntry[]>
  // Siembra idempotente de la tabla vacía (F144.5): la escritura vive en data,
  // nunca dentro del querier de useLiveQuery del hook.
  ensureSeeded(): Promise<void>
  add(s: Omit<SupplementEntry, 'id' | 'createdAt'>): Promise<number>
  update(id: number, changes: Partial<SupplementEntry>): Promise<unknown>
  delete(id: number): Promise<unknown>
}

// Fotos de progreso corporal.
export interface ProgressPhotoRepository {
  getAll(): Promise<ProgressPhotoEntry[]>
  // Conteo liviano para medidas que solo necesitan el número de fotos (F120/PH-1):
  // count() indexado de Dexie, sin materializar las data URLs de la tabla.
  count(): Promise<number>
  getByDate(localDate: string): Promise<ProgressPhotoEntry | undefined>
  upsert(entry: Omit<ProgressPhotoEntry, 'id' | 'createdAt'>): Promise<number>
  delete(id: number): Promise<unknown>
}

// Planes de periodización.
export interface PeriodizationRepository {
  getAll(): Promise<PeriodizationPlanRow[]>
  getActive(): Promise<PeriodizationPlanRow | undefined>
  create(plan: Omit<PeriodizationPlanRow, 'id' | 'createdAt'>): Promise<number>
  update(id: number, changes: Partial<PeriodizationPlanRow>): Promise<unknown>
  delete(id: number): Promise<unknown>
  setActive(id: number): Promise<unknown>
}

// Claims durables de logros (F158): inserción idempotente por clave natural.
export interface ClaimInsertResult {
  inserted: AchievementClaimRow[]
  existing: AchievementClaimRow[]
}

export interface AchievementClaimRepository {
  getAll(): Promise<AchievementClaimRow[]>
  claimIfAbsent(candidates: AchievementClaimCandidate[]): Promise<ClaimInsertResult>
  clear(): Promise<void>
}

// F148.4: autenticación. La implementación real (Supabase EU) vive en ./authRepo; la UI
// y el cambio de cuenta (data/accountSession) dependen solo de esta interfaz.
// Los tokens nunca salen de la implementación: hacia afuera solo viaja AuthSession.
export interface AuthRepository {
  getSession(): Promise<AuthSession | null>
  // Google redirige al proveedor; la sesión llega después por onSessionChange.
  signInWithGoogle(): Promise<void>
  // Envía el enlace de inicio de sesión; la sesión llega después por onSessionChange.
  // El mismo correo trae también el código de 6 dígitos (S10).
  // createIfMissing:false evita crear una cuenta nueva (S3, T2 avisa antes).
  sendMagicLink(email: string, options?: SendMagicLinkOptions): Promise<void>
  // F148.4 T5 (S10): canjea el código de 6 dígitos (verifyOtp type email) y devuelve
  // la sesión; los tokens nunca salen de la implementación.
  verifyEmailCode(email: string, code: string): Promise<AuthSession>
  signOut(): Promise<void>
  onSessionChange(listener: (session: AuthSession | null) => void): () => void
  // F148.4 T5 (L11): avisa cuando el enlace (deep link o ?code=) no se pudo canjear
  // (vencido o ya usado), sin exponer la URL ni el código.
  onLinkError(listener: () => void): () => void
}
