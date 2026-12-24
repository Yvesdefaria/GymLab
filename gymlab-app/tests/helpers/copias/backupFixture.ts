// Fixtures de verificación T3 (S2/S3): base v24 poblada en las 30 tablas del
// registro de backup, con Blob en la foto y datos derivados coherentes con los
// pasos post-import. Se siembra como restauración para conservar los timestamps.
import type { BackupFile } from '@/data/backup'
import { markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import type { GymLabDB } from '@/data/repositories/dexie/schema'

export const FIXTURE_T0 = '2026-05-01T09:00:00.000Z'
export const FIXTURE_T1 = '2026-05-01T10:00:00.000Z'
export const FIXTURE_T2 = '2026-05-02T10:00:00.000Z'

export const PHOTO_BYTES = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]
export const photoBlob = (): Blob =>
  new Blob([Uint8Array.from(PHOTO_BYTES)], { type: 'image/jpeg' })

export const populatedTables = (): Record<string, unknown[]> => ({
  exercises: [
    {
      id: 5,
      slug: 'press-banca',
      name: 'Press banca',
      muscleGroup: 'pecho',
      muscleZones: ['pecho'],
      muscles: { pectoral: 1 },
      equipment: ['barra', 'banco'],
      instructions: 'Baja controlado',
      category: 'fuerza',
      imageUrls: ['/exercises/5.jpg'],
      externalId: 'ext-5',
    },
  ],
  routines: [
    {
      id: 10001,
      slug: 'mi-rutina',
      title: 'Mi rutina',
      objective: 'fuerza',
      level: 'principiante',
      description: 'Rutina propia',
      daysCount: 1,
      isCustom: true,
      uid: 'r-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  routineDays: [
    { id: 10003, routineId: 10001, dayIndex: 0, name: 'Día 1', uid: 'd-uid-1', updatedAt: FIXTURE_T1 },
  ],
  routineItems: [
    {
      id: 10005,
      routineDayId: 10003,
      exerciseId: 5,
      targetSets: 3,
      targetReps: 8,
      restSec: 90,
      order: 0,
      notes: 'Item',
      supersetGroup: 'A',
      uid: 'i-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  workouts: [
    {
      id: 1,
      startedAt: FIXTURE_T0,
      finishedAt: FIXTURE_T1,
      routineId: 10001,
      routineDayId: 10003,
      routineSlug: 'mi-rutina',
      dayIndex: 0,
      localDate: '2026-05-01',
      notes: 'Nota de sesión',
      totalVolume: 400,
      muscleSnapshot: { 5: { pectoral: 1 } },
      uid: 'w-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  workoutSets: [
    {
      id: 1,
      workoutId: 1,
      exerciseId: 5,
      setNumber: 1,
      weightKg: 80,
      reps: 5,
      completed: true,
      createdAt: FIXTURE_T0,
      rpe: 8,
      rir: 2,
      isWarmup: false,
      uid: 's-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  papers: [
    {
      id: 1,
      slug: 'paper-1',
      title: 'Paper',
      authors: ['A'],
      year: 2024,
      topic: 'fuerza',
      summary: 'Resumen',
      url: 'https://example.com',
    },
  ],
  guides: [
    {
      id: 1,
      slug: 'guide-1',
      title: 'Guía',
      category: 'fuerza',
      summary: 'Resumen',
      content: 'Contenido',
    },
  ],
  profile: [
    {
      id: 1,
      displayName: 'Atleta',
      weeklyGoal: 3,
      heightCm: 180,
      bodySex: 'masculino',
      birthDate: '1990-01-01',
      units: 'kg',
      uid: 'p-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  activeProgram: [
    {
      id: 1,
      routineId: 10001,
      startDate: '2026-05-01',
      weekdays: [1, 3, 5],
      createdAt: FIXTURE_T0,
      deloadActive: false,
      deloadUntil: null,
    },
  ],
  prs: [
    {
      id: 1,
      exerciseId: 5,
      weightKg: 80,
      reps: 5,
      date: FIXTURE_T0,
    },
  ],
  exerciseAlias: [{ from: 4, to: 5, reason: 'rename', createdAt: FIXTURE_T0 }],
  meta: [
    { key: 'profileName', value: 'Atleta' },
    { key: 'stepsGoal', value: '8000' },
    { key: 'onboardingDone', value: 'true' },
    { key: 'settings', value: JSON.stringify({ telemetry: false, language: 'es', units: 'kg' }) },
    { key: 'theme', value: 'dark' },
  ],
  socialProfiles: [
    {
      id: 'sp-1',
      handle: '@yo',
      displayName: 'Yo',
      avatarUrl: null,
      bio: 'Bio',
      createdAt: FIXTURE_T0,
      remoteId: null,
      syncedAt: null,
    },
  ],
  posts: [
    {
      id: 'post-1',
      authorId: 'sp-1',
      type: 'workout',
      workoutId: 1,
      caption: 'Hecho',
      mediaIds: [],
      visibility: 'private',
      createdAt: FIXTURE_T0,
      remoteId: null,
      syncedAt: null,
    },
  ],
  postMedia: [
    {
      id: 'pm-1',
      localUri: 'file:///media.jpg',
      mimeType: 'image/jpeg',
      width: 100,
      height: 100,
      createdAt: FIXTURE_T0,
      remoteId: null,
      syncedAt: null,
    },
  ],
  bodyWeight: [
    {
      id: 1,
      localDate: '2026-05-01',
      weightKg: 80.5,
      note: 'Peso',
      createdAt: FIXTURE_T0,
      uid: 'bw-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  bodyMeasurements: [
    {
      id: 1,
      localDate: '2026-05-01',
      chestCm: 100,
      waistCm: 80,
      hipsCm: 95,
      createdAt: FIXTURE_T0,
      uid: 'bm-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  skinfolds: [
    {
      id: 1,
      localDate: '2026-05-01',
      triceps: 10,
      subscapular: 12,
      createdAt: FIXTURE_T0,
      uid: 'sk-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  exerciseNotes: [{ exerciseId: 5, note: 'Nota de ejercicio', updatedAt: FIXTURE_T1 }],
  dailySteps: [
    {
      id: 1,
      localDate: '2026-05-01',
      steps: 8000,
      distanceKm: 5.6,
      source: 'manual',
      createdAt: FIXTURE_T0,
      uid: 'ds-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  sessionJournals: [
    {
      id: 1,
      workoutId: 1,
      energy: 4,
      sleep: 3,
      mood: 5,
      soreness: 2,
      createdAt: FIXTURE_T0,
      uid: 'sj-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  benchmarkResults: [
    {
      id: 1,
      exercise: 'banca',
      weightKg: 80,
      reps: 5,
      e1rm: 93.3,
      bodyWeightKg: 80.5,
      testedAt: FIXTURE_T0,
      uid: 'br-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  foods: [
    {
      id: 1,
      name: 'Pollo',
      foodKey: 'pollo',
      kcal: 165,
      proteinG: 31,
      carbsG: 0,
      fatG: 3.6,
      category: 'proteina',
      baseGrams: 100,
      raw: false,
      uid: 'f-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  mealEntries: [
    {
      id: 1,
      localDate: '2026-05-01',
      mealType: 'lunch',
      items: [
        {
          foodId: 1,
          foodKey: 'pollo',
          grams: 150,
          kcal: 247.5,
          proteinG: 46.5,
          carbsG: 0,
          fatG: 5.4,
        },
      ],
      note: 'Comida',
      createdAt: FIXTURE_T0,
      uid: 'me-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  supplements: [
    {
      id: 1,
      name: 'Creatina',
      dose: '5 g',
      frequency: 'diario',
      timeOfDay: '08:00',
      active: true,
      createdAt: FIXTURE_T0,
      lastCheckedAt: FIXTURE_T0,
      uid: 'sup-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  progressPhotos: [
    {
      id: 1,
      localDate: '2026-05-01',
      frontUri: 'file:///frente.jpg',
      sideUri: null,
      backUri: null,
      note: 'Foto',
      createdAt: FIXTURE_T0,
      frontBlob: photoBlob(),
    },
  ],
  workoutTemplates: [
    {
      id: 1,
      name: 'Express',
      description: 'Rápida',
      category: 'express',
      totalMinutes: 15,
      exercises: [{ name: 'Flexiones', description: '3x10', durationSeconds: 60 }],
      uid: 'wt-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  periodizationPlans: [
    {
      id: 1,
      name: 'Plan',
      startDate: '2026-05-01',
      mesocycles: [],
      isActive: true,
      createdAt: FIXTURE_T0,
      uid: 'pp-uid-1',
      updatedAt: FIXTURE_T1,
    },
  ],
  achievementClaims: [
    {
      id: 1,
      uid: 'ac-uid-1',
      achievementId: 'diez-mil-dia',
      claimKey: 'diez-mil-dia:day:2026-05-01',
      cycleKey: 'day:2026-05-01',
      earnedLocalDate: '2026-05-01',
      criteriaVersion: 'v1',
      createdAt: FIXTURE_T0,
      updatedAt: FIXTURE_T1,
    },
  ],
  wearableDays: [
    {
      id: 1,
      localDate: '2026-05-01',
      sleepStartMs: Date.parse('2026-04-30T23:00:00.000Z'),
      sleepEndMs: Date.parse('2026-05-01T06:30:00.000Z'),
      sleepAsleepMinutes: 420,
      sleepSource: 'com.reloj',
      restingHeartRate: 58,
      restingHeartRateAt: Date.parse('2026-05-01T07:00:00.000Z'),
      restingHeartRateSource: 'com.reloj',
      updatedAt: FIXTURE_T1,
    },
  ],
  wearableSessions: [
    {
      id: 1,
      externalId: 's1',
      sessionKey: 'com.reloj:s1',
      startMs: Date.parse(FIXTURE_T0),
      endMs: Date.parse(FIXTURE_T1),
      localDate: '2026-05-01',
      type: 'strength_training',
      title: 'Pesas',
      calories: 200,
      source: 'com.reloj',
      updatedAt: FIXTURE_T1,
    },
  ],
  workoutHeartRates: [
    {
      id: 1,
      workoutUid: 'w-uid-1',
      source: 'com.reloj',
      avgBpm: 130,
      maxBpm: 165,
      sampleCount: 12,
      curveKind: 'curve',
      points: [{ t: Date.parse(FIXTURE_T0), bpm: 130 }],
      updatedAt: FIXTURE_T1,
    },
  ],
})

// Datos distintos que ya estaban en el destino antes de sobrescribir.
export const otherTables = (): Record<string, unknown[]> => ({
  workouts: [
    {
      id: 9,
      startedAt: FIXTURE_T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-04-01',
      notes: 'otro teléfono',
      uid: 'w-other',
      updatedAt: FIXTURE_T1,
    },
  ],
  meta: [
    { key: 'theme', value: 'light' },
    { key: 'settings', value: JSON.stringify({ telemetry: false, language: 'en' }) },
  ],
  progressPhotos: [
    {
      id: 9,
      localDate: '2026-04-01',
      frontUri: 'file:///otra.jpg',
      sideUri: null,
      backUri: null,
      createdAt: FIXTURE_T0,
      frontBlob: photoBlob(),
    },
  ],
  achievementClaims: [
    {
      id: 9,
      uid: 'claim-other',
      achievementId: 'otro',
      claimKey: 'otro:once',
      cycleKey: 'once',
      earnedLocalDate: '2026-04-01',
      criteriaVersion: 'v1',
      createdAt: FIXTURE_T0,
      updatedAt: FIXTURE_T1,
    },
  ],
  foods: [
    {
      id: 9,
      name: 'Otro',
      foodKey: 'otro',
      kcal: 100,
      proteinG: 1,
      carbsG: 1,
      fatG: 1,
      category: 'otro',
      uid: 'food-other',
      updatedAt: FIXTURE_T1,
    },
  ],
})

export const seedTables = async (db: GymLabDB, tables: Record<string, unknown[]>): Promise<void> => {
  const names = Object.keys(tables).filter((name) => (tables[name] ?? []).length > 0)
  await db.transaction('rw', names as never, async (tx) => {
    markRestoreTransaction(tx)
    for (const name of names) {
      await db.table(name).bulkAdd(tables[name] as never)
    }
  })
}

export const backupFileOf = (tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 24,
  exportedAt: FIXTURE_T1,
  tables,
})

const normalizeValue = async (value: unknown): Promise<unknown> => {
  if (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Blob).arrayBuffer === 'function' &&
    typeof (value as Blob).type === 'string'
  ) {
    const blob = value as Blob
    return {
      __blob: {
        type: blob.type,
        bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
      },
    }
  }
  if (Array.isArray(value)) return Promise.all(value.map(normalizeValue))
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      out[key] = await normalizeValue((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

// Normaliza tablas para comparar todos los campos (incluidos bytes de Blob) con toEqual.
export const normalizeTables = async (
  tables: Record<string, unknown[]>,
): Promise<Record<string, unknown>> => {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(tables).sort()) {
    out[key] = await normalizeValue(tables[key])
  }
  return out
}
