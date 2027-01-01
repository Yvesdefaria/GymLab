// Migraciones versionadas de IndexedDB (F144.7). Se aplican antes de abrir la base;
// cada versión nueva se agrega al final sin modificar las anteriores.
import type { GymLabDB } from './schema'
import { compareOptionalSyncTimestamps } from '@/domain/syncTimestamps'
import { SYNC_TABLES } from './schema'
import { META_KEYS, PERIODIZATION_ACTIVE_UID_META_KEY, SYNCED_META_KEYS } from '@/domain/metaKeys'
import { NEW_SYNCABLE_TABLES } from '@/domain/syncableTables'
import { dedupeByLocalDate, PER_DAY_DEDUPE_ON_MIGRATION } from '@/domain/perDayTables'
import { backfillCatalogRefs } from '@/data/migrations/backfillCatalogRefs'
import { newUid } from './uid'
import { migrateJournalNotesToWorkouts } from '@/data/sessionNoteMigration'
import { rebuildPrsAndVolumes } from '@/data/migrations/rebuildPrsAndVolumes'
import {
  reclassifyRowExercises,
  type CategoryMigrationTable,
} from '@/data/migrations/reclassifyRowExercises'
import { reclassifyChestPushExercises } from '@/data/migrations/reclassifyChestPushExercises'
import { backfillUidV7 } from '@/data/migrations/backfillUidV7'

export const applyMigrations = (db: GymLabDB): void => {
// v1: schema inicial con catálogo y entrenamientos básicos.
db.version(1).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  profile: 'id',
  prs: 'exerciseId',
})

// v2: añade guías, programa activo, meta y social; migra workouts a localDate.
db.version(2)
  .stores({
    exercises: 'id, slug, muscleGroup',
    routines: 'id, slug, objective, level',
    routineDays: 'id, routineId',
    routineItems: 'id, routineDayId, exerciseId',
    workouts: 'id, startedAt, routineId, localDate',
    workoutSets: 'id, workoutId, exerciseId',
    papers: 'id, slug, topic',
    guides: 'id, slug, category',
    profile: 'id',
    activeProgram: 'id, routineId',
    prs: 'exerciseId',
    meta: 'key',
    socialProfiles: 'id, handle',
    posts: 'id, authorId, createdAt, type',
    postMedia: 'id',
  })
  // Rellena localDate y routineDayId en workouts existentes para no perder datos.
  .upgrade(async (tx) => {
    const workouts = await tx.table('workouts').toArray()
    for (const w of workouts) {
      const started = w.startedAt ? new Date(w.startedAt) : new Date()
      const localDate =
        w.localDate ??
        `${started.getFullYear()}-${String(started.getMonth() + 1).padStart(2, '0')}-${String(started.getDate()).padStart(2, '0')}`
      await tx.table('workouts').update(w.id, {
        localDate,
        routineDayId: w.routineDayId ?? null,
      })
    }
  })

// v3: añade registro de peso y notas por ejercicio.
db.version(3).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
})

// v4: añade medidas corporales y pliegues cutáneos.
db.version(4).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
})

// v5: añade bitácora post-entreno (journal de sesión).
db.version(5).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
})

// v6: añade resultados de benchmark tests (fuerza máxima).
db.version(6).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
})

// v7: añade nutrición (catálogo de alimentos y registros de comida).
db.version(7).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
})

// v8: añade suplementación (tracking de suplementos).
db.version(8).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
  supplements: 'id, name, active',
})

// v9: fotos de progreso corporal (frente/lateral/espalda).
db.version(9).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
  supplements: 'id, name, active',
  progressPhotos: 'id, localDate',
})

// v10: campos de cardio en workoutSets (durationSeconds, distanceMeters).
db.version(10).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
  supplements: 'id, name, active',
  progressPhotos: 'id, localDate',
})

// v11: templates de sesión rápida (custom del usuario).
db.version(11).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
  supplements: 'id, name, active, lastCheckedAt',
  progressPhotos: 'id, localDate',
  workoutTemplates: 'id, category',
})

// v12: plan de periodización.
db.version(12).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
  supplements: 'id, name, active',
  progressPhotos: 'id, localDate',
  workoutTemplates: 'id, category',
  periodizationPlans: 'id, isActive, createdAt',
})

// v13: registro diario de pasos (una fila por localDate, índice único por día).
db.version(13).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  dailySteps: 'id, &localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
  supplements: 'id, name, active',
  progressPhotos: 'id, localDate',
  workoutTemplates: 'id, category',
  periodizationPlans: 'id, isActive, createdAt',
})

// v14: índice por `date` en `prs` para consultar solo la ventana de una sesión
// (F120/S2) sin materializar la tabla completa en cada detalle del historial.
db.version(14).stores({
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  guides: 'id, slug, category',
  profile: 'id',
  activeProgram: 'id, routineId',
  prs: 'exerciseId, date',
  meta: 'key',
  socialProfiles: 'id, handle',
  posts: 'id, authorId, createdAt, type',
  postMedia: 'id',
  bodyWeight: 'id, localDate',
  dailySteps: 'id, &localDate',
  exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
  supplements: 'id, name, active',
  progressPhotos: 'id, localDate',
  workoutTemplates: 'id, category',
  periodizationPlans: 'id, isActive, createdAt',
})

// v15: unifica la nota de sesión en workouts.notes (F84): mueve la nota del
// journal al workout y limpia el campo viejo (fuente única).
db.version(15)
  .stores({
    exercises: 'id, slug, muscleGroup',
    routines: 'id, slug, objective, level',
    routineDays: 'id, routineId',
    routineItems: 'id, routineDayId, exerciseId',
    workouts: 'id, startedAt, routineId, localDate',
    workoutSets: 'id, workoutId, exerciseId',
    papers: 'id, slug, topic',
    guides: 'id, slug, category',
    profile: 'id',
    activeProgram: 'id, routineId',
    prs: 'exerciseId, date',
    meta: 'key',
    socialProfiles: 'id, handle',
    posts: 'id, authorId, createdAt, type',
    postMedia: 'id',
    bodyWeight: 'id, localDate',
    dailySteps: 'id, &localDate',
    exerciseNotes: 'exerciseId',
    bodyMeasurements: 'id, localDate',
    skinfolds: 'id, localDate',
    sessionJournals: 'id, workoutId',
    benchmarkResults: 'id, exercise, testedAt',
    foods: 'id, name, category',
    mealEntries: 'id, localDate, mealType',
    supplements: 'id, name, active',
    progressPhotos: 'id, localDate',
    workoutTemplates: 'id, category',
    periodizationPlans: 'id, isActive, createdAt',
  })
  .upgrade(async (tx) => {
    await migrateJournalNotesToWorkouts(tx)
  })

// v16: elimina la tabla `prs` con la clave vieja (exerciseId). La clave nueva
// ([exerciseId + reps]) no se puede imponer cambiando la primary key de una tabla
// existente; Dexie exige borrarla y recrearla. La v17 la crea y la reconstruye.
db.version(16).stores({
  prs: null,
})

// v17: PR como hecho por ejercicio y reps (1..12), sin `estimated1RM` persistido.
// Reconstruye los récords desde `workoutSets`; la operación es determinista y
// re-ejecutable: la tabla de PRs se puede tirar y volver a generar.
db.version(17)
  .stores({
    prs: '++id, &[exerciseId+reps], exerciseId, reps, date',
    exerciseAlias: 'from, to',
  })
  .upgrade(async (tx) => {
    const sets = await tx.table('workoutSets').toArray()
    const { prs } = rebuildPrsAndVolumes(sets)
    const now = new Date().toISOString()

    await tx.table('prs').clear()
    if (prs.length > 0) {
      await tx.table('prs').bulkAdd(
        prs.map((pr) => ({ ...pr, uid: newUid(), updatedAt: now }))
      )
    }
  })

// newUid vive en ./uid (F144.7).

// v18: prepara las tablas sincronizables con identidad estable y timestamp de
// actualización. `uid` se rellena en la migración y se mantiene en cada escritura
// mediante hooks; los ids numéricos siguen siendo la PK local.
// SYNC_TABLES vive en ./schema (F144.7).

db.version(18)
  .stores({
    workouts: 'id, startedAt, routineId, localDate, &uid, updatedAt',
    workoutSets: 'id, workoutId, exerciseId, &uid, updatedAt',
    routines: 'id, slug, objective, level, &uid, updatedAt',
    routineDays: 'id, routineId, &uid, updatedAt',
    routineItems: 'id, routineDayId, exerciseId, &uid, updatedAt',
    bodyWeight: 'id, localDate, &uid, updatedAt',
    profile: 'id, &uid, updatedAt',
  })
  .upgrade(async (tx) => {
    const now = new Date().toISOString()
    for (const name of SYNC_TABLES) {
      await tx.table(name).toCollection().modify((row: Record<string, unknown>) => {
        row.uid ??= newUid()
        row.updatedAt ??= row.createdAt ?? row.startedAt ?? row.localDate ?? now
      })
    }
    // El volumen ya es derivado: se elimina la cache vieja de la cabecera.
    await tx.table('workouts').toCollection().modify((row: Record<string, unknown>) => {
      delete row.totalVolume
    })
  })

// v19: F139.18 — los remos persistidos como cardio por el heurístico viejo (`\brow\b`)
// vuelven a fuerza. Solo corrige `cardio → fuerza` en filas con el token suelto `row`;
// no toca rutinas, workouts ni categorías explícitas (la tabla de ejercicios solo la
// escribe el reseeder). Recalcular en memoria no alcanza: `category` ya está guardado.
db.version(19).upgrade(async (tx) => {
  await reclassifyRowExercises(tx.table('exercises') as CategoryMigrationTable)
})

// v20: F142 — los empujes de pecho que el heurístico viejo persistió como cardio por
// `run`/`jump` vuelven a fuerza. Solo corrige esos dos slugs; los saltos de pierna
// siguen cardio y el volumen ya los excluye por F138.
db.version(20).upgrade(async (tx) => {
  await reclassifyChestPushExercises(tx.table('exercises') as CategoryMigrationTable)
})

// v21: F147 — el uid pasa a UUID v7 (ordenable por creación) antes de que las
// cuentas construyan identidad encima. Reasigna los v4 existentes y es idempotente.
db.version(21).upgrade(backfillUidV7)

// v22: F158 — claims durables de logros repetibles. `claimKey` es la clave
// natural determinista y única; `uid`/`updatedAt` quedan listos para sync local.
db.version(22).stores({
  achievementClaims: '++id, achievementId, &claimKey, earnedLocalDate, &uid, updatedAt',
})

// v23: F148.5 (b) — identidad de sync para las tablas que van a viajar con la cuenta
// (`NEW_SYNCABLE_TABLES`; las fotos quedan fuera por decisión del usuario). Mismo patrón
// que v18: índice único `uid`, `updatedAt` indexado y relleno en el upgrade sin tocar
// el resto de los campos. La copia previa (migrationSnapshot) corre antes de abrir.
db.version(23)
  .stores({
    dailySteps: 'id, &localDate, &uid, updatedAt',
    bodyMeasurements: 'id, localDate, &uid, updatedAt',
    skinfolds: 'id, localDate, &uid, updatedAt',
    sessionJournals: 'id, workoutId, &uid, updatedAt',
    benchmarkResults: 'id, exercise, testedAt, &uid, updatedAt',
    foods: 'id, name, category, &uid, updatedAt',
    mealEntries: 'id, localDate, mealType, &uid, updatedAt',
    supplements: 'id, name, active, &uid, updatedAt',
    workoutTemplates: 'id, category, &uid, updatedAt',
    periodizationPlans: 'id, isActive, createdAt, &uid, updatedAt',
  })
  .upgrade(async (tx) => {
    // F148.5 (c): una fila por día (C4) antes del índice único de v24. Las descartadas
    // quedan en la copia previa (migrationSnapshot) y se cuentan en meta.
    const dropped: Record<string, number> = {}
    for (const name of PER_DAY_DEDUPE_ON_MIGRATION) {
      const rows = (await tx.table(name).toArray()) as { id: number; localDate?: string }[]
      const { dropped: losers } = dedupeByLocalDate(rows)
      if (losers.length === 0) continue
      await tx.table(name).bulkDelete(losers.map((r) => r.id))
      dropped[name] = losers.length
    }
    if (Object.keys(dropped).length > 0) {
      await tx.table('meta').put({ key: META_KEYS.migrationV23Dropped, value: JSON.stringify(dropped) })
    }

    // F148.5 (d): entrenos y programa activo de rutinas del catálogo guardan también
    // `routineSlug`/`dayIndex` (C2). Un id que ya no está en el catálogo no se toca: el
    // entreno sobrevive sin slug y se cuenta en meta.
    const unresolved = await backfillCatalogRefs({
      routines: tx.table('routines'),
      routineDays: tx.table('routineDays'),
      workouts: tx.table('workouts'),
      activeProgram: tx.table('activeProgram'),
    })
    if (Object.keys(unresolved).length > 0) {
      await tx.table('meta').put({ key: META_KEYS.migrationV23Unresolved, value: JSON.stringify(unresolved) })
    }

    const now = new Date().toISOString()
    for (const name of NEW_SYNCABLE_TABLES) {
      await tx.table(name).toCollection().modify((row: Record<string, unknown>) => {
        row.uid ??= newUid()
        row.updatedAt ??= row.createdAt ?? row.testedAt ?? row.localDate ?? now
      })
    }
  })

// v24: F148.5 (c) — índice único por día en peso, medidas y pliegues (v23 ya dejó una
// fila por día; en un solo paso IndexedDB abortaría la versión ante duplicados).
db.version(24).stores({
  bodyWeight: 'id, &localDate, &uid, updatedAt',
  bodyMeasurements: 'id, &localDate, &uid, updatedAt',
  skinfolds: 'id, &localDate, &uid, updatedAt',
})

// v25: F150 U2 — singletons con marca de edición (C3/C7) y puntero único al plan activo
// (C8). Conserva filas y campos: rellena updatedAt, deriva isActive y solo elimina un
// puntero colgante que apunte a un plan inexistente sin plan activo al que caer.
db.version(25)
  .stores({
    meta: 'key, updatedAt',
    activeProgram: 'id, routineId, updatedAt',
  })
  .upgrade(async (tx) => {
    const now = new Date().toISOString()
    const metaTable = tx.table('meta')
    const syncedMeta = new Set<string>(SYNCED_META_KEYS)
    for (const row of (await metaTable.toArray()) as Record<string, unknown>[]) {
      if (typeof row.key !== 'string' || !syncedMeta.has(row.key)) continue
      if (typeof row.updatedAt === 'string' && row.updatedAt !== '') continue
      await metaTable.update(row.key, { updatedAt: now })
    }

    const programTable = tx.table('activeProgram')
    for (const row of (await programTable.toArray()) as Record<string, unknown>[]) {
      if (typeof row.updatedAt === 'string' && row.updatedAt !== '') continue
      const fallback =
        typeof row.createdAt === 'string' && row.createdAt !== '' ? row.createdAt : now
      await programTable.update(row.id, { updatedAt: fallback })
    }

    // C8: un solo plan activo. El puntero existente manda si apunta a un plan vivo; si
    // falta o está colgante, se deriva del isActive heredado (el más reciente gana) y se
    // normalizan los booleanos. Un puntero colgante sin activos se elimina.
    const planTable = tx.table('periodizationPlans')
    const plans = (await planTable.toArray()) as Record<string, unknown>[]
    const pointerKey = PERIODIZATION_ACTIVE_UID_META_KEY
    const pointerRow = (await metaTable.get(pointerKey)) as Record<string, unknown> | undefined
    const pointer =
      typeof pointerRow?.value === 'string' && pointerRow.value !== '' ? pointerRow.value : undefined
    const byUid = new Map(
      plans
        .filter((plan) => typeof plan.uid === 'string' && plan.uid !== '')
        .map((plan) => [plan.uid as string, plan]),
    )
    let winnerUid = pointer !== undefined && byUid.has(pointer) ? pointer : undefined
    if (winnerUid === undefined) {
      const actives = plans.filter(
        (plan) => Boolean(plan.isActive) && typeof plan.uid === 'string' && plan.uid !== '',
      )
      if (actives.length > 0) {
        const winner = actives.reduce((a, b) => {
          const bTime =
            typeof b.updatedAt === 'string' && b.updatedAt !== ''
              ? b.updatedAt
              : typeof b.createdAt === 'string'
                ? b.createdAt
                : undefined
          const aTime =
            typeof a.updatedAt === 'string' && a.updatedAt !== ''
              ? a.updatedAt
              : typeof a.createdAt === 'string'
                ? a.createdAt
                : undefined
          return compareOptionalSyncTimestamps(bTime, aTime) > 0 ? b : a
        })
        winnerUid = winner.uid as string
      }
    }
    if (winnerUid === undefined) {
      if (pointerRow) await metaTable.delete(pointerKey)
      return
    }

    if (pointerRow) {
      if (pointerRow.value !== winnerUid) {
        await metaTable.update(pointerKey, { value: winnerUid, updatedAt: now })
      } else if (typeof pointerRow.updatedAt !== 'string' || pointerRow.updatedAt === '') {
        await metaTable.update(pointerKey, { updatedAt: now })
      }
    } else {
      await metaTable.put({ key: pointerKey, value: winnerUid, updatedAt: now })
    }
    for (const plan of plans) {
      const shouldBeActive = plan.uid === winnerUid
      if (plan.isActive !== shouldBeActive) {
        await planTable.update(plan.id, { isActive: shouldBeActive })
      }
    }
  })

// v26: F150 U3 — estado local del motor de sync (base de cuenta): outbox una entrada
// por registro, tombstones con identidad, cursor por tabla y estado singleton.
// Aditiva: no modifica tablas existentes ni requiere upgrade de datos.
db.version(26).stores({
  syncOutbox: '++seq, &[tableName+recordKey], status, nextAttemptAt',
  syncTombstones: '[tableName+recordKey], deletedAt',
  syncCursors: 'tableName',
  syncState: 'key',
})

// v27: Fase 161 T4 — datos del reloj por Health Connect (F161). Tres tablas nuevas
// solo del dispositivo + copia de seguridad: no sincronizan ni encolan outbox.
// Aditiva: no modifica tablas existentes ni requiere upgrade de datos.
db.version(27).stores({
  wearableDays: 'id, &localDate, updatedAt',
  wearableSessions: 'id, &sessionKey, startMs, localDate, source, updatedAt',
  workoutHeartRates: 'id, &workoutUid, updatedAt',
})
}
