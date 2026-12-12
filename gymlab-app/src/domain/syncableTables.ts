// F148.5 (b): tablas que van a sincronizar con la cuenta (F150). Cada una lleva `uid` v7
// y `updatedAt` mantenidos por los hooks de sync. Fuera, por decisión: `progressPhotos`
// (el usuario: «Todo menos las fotos, por ahora»), las filas únicas por clave natural
// (`activeProgram`, `exerciseNotes`, `meta`; C3), el catálogo sembrado (C2), `prs` (se
// reconstruye) y lo social (función no activa).

// Las 7 originales (F133/F144.7); se repiten acá para que el dominio no dependa de Dexie.
export const ORIGINAL_SYNC_TABLES = [
  'workouts',
  'workoutSets',
  'routines',
  'routineDays',
  'routineItems',
  'bodyWeight',
  'profile',
] as const

// Las que v23 suma (migrations.ts).
export const NEW_SYNCABLE_TABLES = [
  'bodyMeasurements',
  'skinfolds',
  'dailySteps',
  'mealEntries',
  'foods',
  'sessionJournals',
  'benchmarkResults',
  'periodizationPlans',
  'workoutTemplates',
  'supplements',
] as const

// `achievementClaims` ya nació con uid/updatedAt en v22 (sync por `claimKey`).
export const SYNCABLE_TABLES = [
  ...ORIGINAL_SYNC_TABLES,
  ...NEW_SYNCABLE_TABLES,
  'achievementClaims',
] as const

export type SyncableTable = (typeof SYNCABLE_TABLES)[number]
