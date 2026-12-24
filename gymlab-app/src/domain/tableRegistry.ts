// Fase 160 T5 (S6, 07a §2 D1): registro único y puro de las 30 tablas de GymLab.
// Declara por tabla lo que antes estaba repartido en listas manuales (backup, merge,
// sync, por día, cohorte, siembra). Las listas exportadas se derivan de acá en el
// mismo orden histórico; `data/repositories/dexie/schema.ts` verifica contra el tipo
// de GymLabDB que no falte ni sobre ninguna tabla.

export type TableName =
  | 'exercises'
  | 'routines'
  | 'routineDays'
  | 'routineItems'
  | 'workouts'
  | 'workoutSets'
  | 'papers'
  | 'guides'
  | 'profile'
  | 'activeProgram'
  | 'prs'
  | 'exerciseAlias'
  | 'meta'
  | 'socialProfiles'
  | 'posts'
  | 'postMedia'
  | 'bodyWeight'
  | 'bodyMeasurements'
  | 'skinfolds'
  | 'exerciseNotes'
  | 'dailySteps'
  | 'sessionJournals'
  | 'benchmarkResults'
  | 'foods'
  | 'mealEntries'
  | 'supplements'
  | 'progressPhotos'
  | 'workoutTemplates'
  | 'periodizationPlans'
  | 'achievementClaims'
  | 'wearableDays'
  | 'wearableSessions'
  | 'workoutHeartRates'

// Etapa en la que la tabla recibió identidad de sync: las 7 originales (v18/v21),
// las 10 que suma v23 y achievementClaims (nació con uid/updatedAt en v22).
export type SyncGroup = 'original' | 'v23' | 'v22'

// `reseeder` = las 8 tablas de la transacción de re-siembra; `onDemand` = semilla
// perezosa del dueño del repo (suplementos).
export type SeedPolicy = 'none' | 'reseeder' | 'onDemand'

export interface TablePolicy {
  // Incluida en exportBackup/importBackup (ALL_TABLES); el orden es el del registro.
  readonly backup: boolean
  // Orden 1..22 del pipeline de merge de identidad (padres antes que hijos); null
  // significa excluida a propósito (EXCLUDED_TABLES).
  readonly mergeOrder: number | null
  // Etapa y orden 1..18 en SYNCABLE_TABLES; null = no sincroniza.
  readonly sync: { readonly group: SyncGroup; readonly order: number } | null
  // Tabla de una fila por día, su orden 1..4 y si v23 la deduplica antes de v24.
  readonly perDay: { readonly order: number; readonly dedupeOnMigration: boolean } | null
  // Orden 1..14 en USER_DATA_TABLES (cohorte de cuentas); null = no cuenta.
  readonly userDataOrder: number | null
  // Política de siembra.
  readonly seeded: SeedPolicy
}

// Exhaustivo: añadir una tabla a GymLabDB/TableName rompe la compilación hasta
// registrarla acá. El orden de las claves es el histórico de ALL_TABLES (backup).
export const TABLE_POLICY = {
  exercises: { backup: true, mergeOrder: null, sync: null, perDay: null, userDataOrder: null, seeded: 'reseeder' },
  routines: { backup: true, mergeOrder: 1, sync: { group: 'original', order: 3 }, perDay: null, userDataOrder: null, seeded: 'reseeder' },
  routineDays: { backup: true, mergeOrder: 2, sync: { group: 'original', order: 4 }, perDay: null, userDataOrder: null, seeded: 'reseeder' },
  routineItems: { backup: true, mergeOrder: 3, sync: { group: 'original', order: 5 }, perDay: null, userDataOrder: null, seeded: 'reseeder' },
  workouts: { backup: true, mergeOrder: 5, sync: { group: 'original', order: 1 }, perDay: null, userDataOrder: 1, seeded: 'none' },
  workoutSets: { backup: true, mergeOrder: 6, sync: { group: 'original', order: 2 }, perDay: null, userDataOrder: null, seeded: 'none' },
  papers: { backup: true, mergeOrder: null, sync: null, perDay: null, userDataOrder: null, seeded: 'reseeder' },
  guides: { backup: true, mergeOrder: null, sync: null, perDay: null, userDataOrder: null, seeded: 'reseeder' },
  profile: { backup: true, mergeOrder: 18, sync: { group: 'original', order: 7 }, perDay: null, userDataOrder: null, seeded: 'reseeder' },
  activeProgram: { backup: true, mergeOrder: 19, sync: null, perDay: null, userDataOrder: null, seeded: 'none' },
  prs: { backup: true, mergeOrder: null, sync: null, perDay: null, userDataOrder: null, seeded: 'none' },
  exerciseAlias: { backup: true, mergeOrder: null, sync: null, perDay: null, userDataOrder: null, seeded: 'none' },
  meta: { backup: true, mergeOrder: 22, sync: null, perDay: null, userDataOrder: null, seeded: 'reseeder' },
  socialProfiles: { backup: true, mergeOrder: null, sync: null, perDay: null, userDataOrder: null, seeded: 'none' },
  posts: { backup: true, mergeOrder: null, sync: null, perDay: null, userDataOrder: 14, seeded: 'none' },
  postMedia: { backup: true, mergeOrder: null, sync: null, perDay: null, userDataOrder: null, seeded: 'none' },
  bodyWeight: { backup: true, mergeOrder: 9, sync: { group: 'original', order: 6 }, perDay: { order: 2, dedupeOnMigration: true }, userDataOrder: 3, seeded: 'none' },
  bodyMeasurements: { backup: true, mergeOrder: 10, sync: { group: 'v23', order: 8 }, perDay: { order: 3, dedupeOnMigration: true }, userDataOrder: 4, seeded: 'none' },
  skinfolds: { backup: true, mergeOrder: 11, sync: { group: 'v23', order: 9 }, perDay: { order: 4, dedupeOnMigration: true }, userDataOrder: 5, seeded: 'none' },
  exerciseNotes: { backup: true, mergeOrder: 20, sync: null, perDay: null, userDataOrder: 10, seeded: 'none' },
  dailySteps: { backup: true, mergeOrder: 12, sync: { group: 'v23', order: 10 }, perDay: { order: 1, dedupeOnMigration: false }, userDataOrder: 2, seeded: 'none' },
  sessionJournals: { backup: true, mergeOrder: 7, sync: { group: 'v23', order: 13 }, perDay: null, userDataOrder: 9, seeded: 'none' },
  benchmarkResults: { backup: true, mergeOrder: 13, sync: { group: 'v23', order: 14 }, perDay: null, userDataOrder: 11, seeded: 'none' },
  foods: { backup: true, mergeOrder: 4, sync: { group: 'v23', order: 12 }, perDay: null, userDataOrder: 7, seeded: 'none' },
  mealEntries: { backup: true, mergeOrder: 8, sync: { group: 'v23', order: 11 }, perDay: null, userDataOrder: 6, seeded: 'none' },
  supplements: { backup: true, mergeOrder: 14, sync: { group: 'v23', order: 17 }, perDay: null, userDataOrder: null, seeded: 'onDemand' },
  progressPhotos: { backup: true, mergeOrder: 21, sync: null, perDay: null, userDataOrder: 8, seeded: 'none' },
  workoutTemplates: { backup: true, mergeOrder: 15, sync: { group: 'v23', order: 16 }, perDay: null, userDataOrder: 13, seeded: 'none' },
  periodizationPlans: { backup: true, mergeOrder: 16, sync: { group: 'v23', order: 15 }, perDay: null, userDataOrder: 12, seeded: 'none' },
  achievementClaims: { backup: true, mergeOrder: 17, sync: { group: 'v22', order: 18 }, perDay: null, userDataOrder: null, seeded: 'none' },
  wearableDays: { backup: true, mergeOrder: 23, sync: null, perDay: null, userDataOrder: 15, seeded: 'none' },
  wearableSessions: { backup: true, mergeOrder: 24, sync: null, perDay: null, userDataOrder: 16, seeded: 'none' },
  workoutHeartRates: { backup: true, mergeOrder: 25, sync: null, perDay: null, userDataOrder: 17, seeded: 'none' },
} as const satisfies Record<TableName, TablePolicy>

type PolicyOf<N extends TableName> = (typeof TABLE_POLICY)[N]

export type MergedTableName = {
  [N in TableName]: PolicyOf<N>['mergeOrder'] extends number ? N : never
}[TableName]

export type ExcludedTableName = {
  [N in TableName]: PolicyOf<N>['mergeOrder'] extends null ? N : never
}[TableName]

export type SyncableTable = {
  [N in TableName]: PolicyOf<N>['sync'] extends null ? never : N
}[TableName]

export type OriginalSyncTable = {
  [N in TableName]: PolicyOf<N>['sync'] extends { readonly group: 'original' } ? N : never
}[TableName]

export type NewSyncableTable = {
  [N in TableName]: PolicyOf<N>['sync'] extends { readonly group: 'v23' } ? N : never
}[TableName]

export type PerDayTable = {
  [N in TableName]: PolicyOf<N>['perDay'] extends null ? never : N
}[TableName]

export type UserDataTable = {
  [N in TableName]: PolicyOf<N>['userDataOrder'] extends number ? N : never
}[TableName]

// Un handler obligatorio por cada tabla con política de merge (clave = tabla). Si el
// registro suma una tabla `merge`, este tipo falta en el objeto de handlers y tsc falla.
export type MergeHandlers<H> = Record<MergedTableName, H>

const TABLE_NAMES = Object.keys(TABLE_POLICY) as TableName[]

const namesWhere = (predicate: (policy: TablePolicy) => boolean): TableName[] =>
  TABLE_NAMES.filter((name) => predicate(TABLE_POLICY[name]))

const orderedWhere = (orderOf: (policy: TablePolicy) => number | null): TableName[] =>
  TABLE_NAMES.map((name) => ({ name, order: orderOf(TABLE_POLICY[name]) }))
    .filter((entry): entry is { name: TableName; order: number } => entry.order !== null)
    .sort((a, b) => a.order - b.order)
    .map(({ name }) => name)

// Listas derivadas: mismos nombres/valores/orden que los exports históricos.
export const ALL_TABLES: readonly TableName[] = namesWhere((p) => p.backup)

export const MERGED_TABLES: readonly MergedTableName[] = orderedWhere(
  (p) => p.mergeOrder,
) as MergedTableName[]

export const EXCLUDED_TABLES: readonly ExcludedTableName[] = namesWhere(
  (p) => p.mergeOrder === null,
) as ExcludedTableName[]

export const ORIGINAL_SYNC_TABLES: readonly OriginalSyncTable[] = orderedWhere((p) =>
  p.sync?.group === 'original' ? p.sync.order : null,
) as OriginalSyncTable[]

export const NEW_SYNCABLE_TABLES: readonly NewSyncableTable[] = orderedWhere((p) =>
  p.sync?.group === 'v23' ? p.sync.order : null,
) as NewSyncableTable[]

export const SYNCABLE_TABLES: readonly SyncableTable[] = orderedWhere(
  (p) => p.sync?.order ?? null,
) as SyncableTable[]

export const PER_DAY_TABLES: readonly PerDayTable[] = orderedWhere(
  (p) => p.perDay?.order ?? null,
) as PerDayTable[]

export const PER_DAY_DEDUPE_ON_MIGRATION: readonly PerDayTable[] = orderedWhere((p) =>
  p.perDay?.dedupeOnMigration ? p.perDay.order : null,
) as PerDayTable[]

export const USER_DATA_TABLES: readonly UserDataTable[] = orderedWhere(
  (p) => p.userDataOrder,
) as UserDataTable[]
