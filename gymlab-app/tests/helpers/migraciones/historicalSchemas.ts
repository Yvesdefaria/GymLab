// Schemas históricos v1..v26 materializados de
// `src/data/repositories/dexie/migrations.ts` (v1–v21 idénticos a `origin/main` f4095276,
// que publica v21; v22 = `achievementClaims`, llegó después en `bb3e3368`).
// v23/v24 añaden los índices de sync y el índice único por día; v25 singletons;
// v26 estado local de sync; v27 tablas de wearables (Fase 161).
// No lee git ni el fuente en runtime: sirve para crear bases legacy reales con Dexie.
export const HISTORICAL_VERSIONS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26,
] as const

export type HistoricalVersion = (typeof HISTORICAL_VERSIONS)[number]

type StoresPatch = Record<string, string | null>

const V1_STORES: Record<string, string> = {
  exercises: 'id, slug, muscleGroup',
  routines: 'id, slug, objective, level',
  routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId',
  workouts: 'id, startedAt, routineId',
  workoutSets: 'id, workoutId, exerciseId',
  papers: 'id, slug, topic',
  profile: 'id',
  prs: 'exerciseId',
}

// Deltas por versión respecto de la anterior (null borra la tabla).
const VERSION_PATCHES: Record<number, StoresPatch> = {
  2: {
    workouts: 'id, startedAt, routineId, localDate',
    guides: 'id, slug, category',
    activeProgram: 'id, routineId',
    meta: 'key',
    socialProfiles: 'id, handle',
    posts: 'id, authorId, createdAt, type',
    postMedia: 'id',
  },
  3: { bodyWeight: 'id, localDate', exerciseNotes: 'exerciseId' },
  4: { bodyMeasurements: 'id, localDate', skinfolds: 'id, localDate' },
  5: { sessionJournals: 'id, workoutId' },
  6: { benchmarkResults: 'id, exercise, testedAt' },
  7: { foods: 'id, name, category', mealEntries: 'id, localDate, mealType' },
  8: { supplements: 'id, name, active' },
  9: { progressPhotos: 'id, localDate' },
  10: {},
  11: { supplements: 'id, name, active, lastCheckedAt', workoutTemplates: 'id, category' },
  12: { supplements: 'id, name, active', periodizationPlans: 'id, isActive, createdAt' },
  13: { dailySteps: 'id, &localDate' },
  14: { prs: 'exerciseId, date' },
  15: {},
  16: { prs: null },
  17: {
    prs: '++id, &[exerciseId+reps], exerciseId, reps, date',
    exerciseAlias: 'from, to',
  },
  18: {
    routines: 'id, slug, objective, level, &uid, updatedAt',
    routineDays: 'id, routineId, &uid, updatedAt',
    routineItems: 'id, routineDayId, exerciseId, &uid, updatedAt',
    workouts: 'id, startedAt, routineId, localDate, &uid, updatedAt',
    workoutSets: 'id, workoutId, exerciseId, &uid, updatedAt',
    profile: 'id, &uid, updatedAt',
    bodyWeight: 'id, localDate, &uid, updatedAt',
  },
  19: {},
  20: {},
  21: {},
  22: {
    achievementClaims:
      '++id, achievementId, &claimKey, earnedLocalDate, &uid, updatedAt',
  },
  23: {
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
  },
  24: {
    bodyWeight: 'id, &localDate, &uid, updatedAt',
    bodyMeasurements: 'id, &localDate, &uid, updatedAt',
    skinfolds: 'id, &localDate, &uid, updatedAt',
  },
  25: {
    meta: 'key, updatedAt',
    activeProgram: 'id, routineId, updatedAt',
  },
  26: {
    syncOutbox: '++seq, &[tableName+recordKey], status, nextAttemptAt',
    syncTombstones: '[tableName+recordKey], deletedAt',
    syncCursors: 'tableName',
    syncState: 'key',
  },
  27: {
    wearableDays: 'id, &localDate, updatedAt',
    wearableSessions: 'id, &sessionKey, startMs, localDate, source, updatedAt',
    workoutHeartRates: 'id, &workoutUid, updatedAt',
  },
}

export const storesForVersion = (version: number): Record<string, string> => {
  if (!Number.isInteger(version) || version < 1) {
    throw new Error(`versión histórica inválida: ${version}`)
  }
  const stores: Record<string, string> = { ...V1_STORES }
  for (let v = 2; v <= version; v += 1) {
    const patch = VERSION_PATCHES[v]
    if (!patch) continue
    for (const [table, spec] of Object.entries(patch)) {
      if (spec === null) delete stores[table]
      else stores[table] = spec
    }
  }
  return stores
}
