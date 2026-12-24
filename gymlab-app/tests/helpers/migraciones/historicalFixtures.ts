// Filas realistas para cada tabla existente en cada versión histórica v1..v27.
// Cubre todas las tablas del registro (33), con Blob real en progressPhotos y
// duplicados por día en peso/medidas/pliegues para verificar el dedupe de v23.
import { ALL_TABLES } from '@/domain/tableRegistry'
import { dedupeByLocalDate, PER_DAY_TABLES } from '@/domain/perDayTables'
import { NEW_SYNCABLE_TABLES, ORIGINAL_SYNC_TABLES } from '@/domain/syncableTables'
import { storesForVersion } from './historicalSchemas'
import { META_KEYS } from '@/domain/metaKeys'

export type Row = Record<string, unknown>

export const FIXTURE = {
  catalogRoutineSlug: 'ppl-volumen',
  catalogDayIndex: 2,
  unresolvedRoutineId: 77,
  droppedDuplicateIds: {
    bodyWeight: 1,
    bodyMeasurements: 1,
    skinfolds: 1,
  },
} as const

const tableIndex = (table: string): number => {
  const index = ALL_TABLES.indexOf(table as (typeof ALL_TABLES)[number])
  if (index < 0) throw new Error(`tabla sin índice en fixture: ${table}`)
  return index
}

const hex12 = (value: number): string => value.toString(16).padStart(12, '0')

const makeUid = (table: string, rowNumber: number, style: 'v4' | 'v7'): string => {
  const suffix = hex12(1000 + tableIndex(table) * 100 + rowNumber)
  return style === 'v7'
    ? `0199c3b4-a800-7000-8000-${suffix}`
    : `3f6a1b2c-4d5e-4f60-8a1b-${suffix}`
}

const withSyncFields = (table: string, rows: Row[], version: number): Row[] => {
  const style = version >= 21 ? 'v7' : 'v4'
  return rows.map((row, index) => ({
    ...row,
    uid: row.uid ?? makeUid(table, index + 1, style),
    updatedAt:
      (row.updatedAt as string | undefined) ??
      (row.createdAt as string | undefined) ??
      (row.startedAt as string | undefined) ??
      (row.testedAt as string | undefined) ??
      (row.localDate as string | undefined) ??
      '2026-06-15T12:00:00.000Z',
  }))
}

const SET_WORKING_5 = '2026-01-05T10:15:00.000Z'
const SET_WORKING_10 = '2026-01-05T10:30:00.000Z'

const rowsForTable = (table: string, version: number): Row[] => {
  switch (table) {
    case 'exercises':
      return [
        {
          id: 1,
          slug: 'press-banca',
          name: 'Press banca',
          muscleGroup: 'pecho',
          muscleZones: ['tronco:pecho'],
          muscles: { pecho: 1, triceps: 0.5 },
          equipment: ['barra', 'banco'],
          instructions: 'Baja controlado hasta el pecho.',
          imageUrls: ['/exercises/press-banca.jpg'],
          externalId: '0047',
          category: 'strength',
        },
        {
          id: 2,
          slug: 'cinta-correr',
          name: 'Cinta de correr',
          muscleGroup: 'piernas',
          equipment: ['maquina'],
          instructions: 'Ritmo constante.',
          imageUrls: [],
          externalId: '9001',
          category: 'cardio',
        },
      ]
    case 'routines':
      return [
        {
          id: 1,
          slug: FIXTURE.catalogRoutineSlug,
          title: 'PPL Volumen',
          objective: 'hipertrofia',
          level: 'intermedio',
          description: 'Rutina del catálogo.',
          daysCount: 1,
          isCustom: false,
          imageUrl: '/images/routines/ppl-volumen.jpg',
        },
        {
          id: 10000,
          slug: 'mi-rutina',
          title: 'Mi rutina',
          objective: 'fuerza',
          level: 'principiante',
          description: 'Rutina propia.',
          daysCount: 1,
          isCustom: true,
          basedOnId: 1,
          titleAuto: 'source',
        },
      ]
    case 'routineDays':
      return [
        {
          id: 5,
          routineId: 1,
          dayIndex: FIXTURE.catalogDayIndex,
          name: 'Empuje',
          basedOnDayId: 3,
          nameAuto: 'source',
        },
        { id: 6, routineId: 10000, dayIndex: 0, name: 'Día 1', nameAuto: 'day' },
      ]
    case 'routineItems':
      return [
        {
          id: 7,
          routineDayId: 5,
          exerciseId: 1,
          targetSets: 4,
          targetReps: 8,
          restSec: 90,
          order: 0,
          supersetGroup: 'A',
          notes: 'Controlar técnica.',
        },
        {
          id: 8,
          routineDayId: 6,
          exerciseId: 1,
          targetSets: 3,
          targetReps: 12,
          restSec: 60,
          order: 1,
        },
      ]
    case 'workouts': {
      const base1 = {
        id: 1,
        startedAt: '2026-01-05T10:00:00.000Z',
        finishedAt: '2026-01-05T11:00:00.000Z',
        routineId: 1,
        notes: 'nota previa',
        muscleSnapshot: { 1: { pecho: 1 } },
        ...(version < 18 ? { totalVolume: 1450 } : {}),
      }
      const base2 = {
        id: 2,
        startedAt: '2026-01-06T10:00:00.000Z',
        finishedAt: '2026-01-06T11:00:00.000Z',
        routineId: 10000,
        notes: 'sesión propia',
        muscleSnapshot: { 1: { pecho: 1 } },
        ...(version < 18 ? { totalVolume: 600 } : {}),
      }
      const base3 = {
        id: 3,
        startedAt: '2026-01-07T09:00:00.000Z',
        finishedAt: null,
        routineId: FIXTURE.unresolvedRoutineId,
        notes: 'suelta',
        ...(version < 18 ? { totalVolume: 300 } : {}),
      }
      return [
        version === 1
          ? base1
          : { ...base1, routineDayId: 5, localDate: '2026-01-05' },
        version === 1
          ? base2
          : { ...base2, routineDayId: 6, localDate: '2026-01-06' },
        version === 1
          ? base3
          : { ...base3, routineDayId: 88, localDate: '2026-01-07' },
      ]
    }
    case 'workoutSets':
      return [
        {
          id: 10,
          workoutId: 1,
          exerciseId: 1,
          setNumber: 1,
          weightKg: 80,
          reps: 5,
          completed: true,
          createdAt: SET_WORKING_5,
          rpe: 8,
          rir: 2,
          isWarmup: false,
          supersetGroup: 'A',
        },
        {
          id: 11,
          workoutId: 1,
          exerciseId: 1,
          setNumber: 2,
          weightKg: 60,
          reps: 10,
          completed: true,
          createdAt: SET_WORKING_10,
          rpe: 7,
          isWarmup: false,
        },
        {
          id: 12,
          workoutId: 1,
          exerciseId: 1,
          setNumber: 0,
          weightKg: 40,
          reps: 10,
          completed: true,
          createdAt: '2026-01-05T10:05:00.000Z',
          isWarmup: true,
        },
        {
          id: 13,
          workoutId: 2,
          exerciseId: 2,
          setNumber: 1,
          weightKg: 0,
          reps: 0,
          completed: true,
          createdAt: '2026-01-06T10:10:00.000Z',
          durationSeconds: 1200,
          distanceMeters: 5000,
        },
      ]
    case 'papers':
      return [
        {
          id: 1,
          slug: 'paper-1',
          title: 'Efecto del volumen',
          authors: 'Autores',
          year: 2020,
          topic: 'hipertrofia',
          summary: 'Resumen.',
          keyPoints: ['Punto 1', 'Punto 2'],
          sourceUrl: 'https://example.com/paper',
          doi: '10.0000/example',
        },
      ]
    case 'profile':
      return [
        {
          id: 1,
          displayName: 'Atleta',
          weeklyGoal: 4,
          createdAt: '2026-01-01T09:00:00.000Z',
          userId: 'usuario-legacy',
        },
      ]
    case 'prs':
      if (version <= 15) {
        return [
          {
            exerciseId: 1,
            weightKg: 70,
            reps: 5,
            date: '2025-12-01T10:00:00.000Z',
            estimated1RM: 80,
          },
        ]
      }
      return [
        {
          id: 1,
          exerciseId: 1,
          weightKg: 80,
          reps: 5,
          date: SET_WORKING_5,
          uid: makeUid('prs', 1, 'v7'),
          updatedAt: SET_WORKING_5,
        },
        {
          id: 2,
          exerciseId: 1,
          weightKg: 60,
          reps: 10,
          date: SET_WORKING_10,
          uid: makeUid('prs', 2, 'v7'),
          updatedAt: SET_WORKING_10,
        },
      ]
    case 'guides':
      return [
        {
          id: 1,
          slug: 'guia-1',
          category: 'entrenamiento',
          title: 'Guía',
          summary: 'Resumen.',
          keyPoints: ['Clave'],
          sections: [{ titulo: 'Intro', contenido: 'Texto' }],
          sourceUrl: 'https://example.com/guide',
        },
      ]
    case 'activeProgram':
      return [
        {
          id: 1,
          routineId: 1,
          startDate: '2026-01-02',
          weekdays: [1, 3, 5],
          createdAt: '2026-01-02T09:00:00.000Z',
          deloadActive: false,
          deloadUntil: null,
          deloadWeek: 4,
        },
      ]
    case 'meta':
      return [
        { key: 'seedVersion', value: '22' },
        {
          key: 'settings',
          value: JSON.stringify({ language: 'es', units: 'metric', theme: 'dark' }),
        },
      ]
    case 'socialProfiles':
      return [
        {
          id: 'sp-1',
          handle: 'atleta',
          displayName: 'Atleta',
          avatarUrl: null,
          bio: 'Bio',
          createdAt: '2026-01-03T09:00:00.000Z',
          remoteId: null,
          syncedAt: null,
        },
      ]
    case 'posts':
      return [
        {
          id: 'post-1',
          authorId: 'sp-1',
          type: 'workout',
          workoutId: 1,
          caption: 'Buen entreno',
          mediaIds: ['pm-1'],
          visibility: 'private',
          createdAt: '2026-01-03T10:00:00.000Z',
          remoteId: null,
          syncedAt: null,
        },
      ]
    case 'postMedia':
      return [
        {
          id: 'pm-1',
          localUri: 'file:///foto.jpg',
          mimeType: 'image/jpeg',
          width: 1080,
          height: 1350,
          createdAt: '2026-01-03T10:00:00.000Z',
          remoteId: null,
          syncedAt: null,
        },
      ]
    case 'bodyWeight':
      return [
        {
          id: 1,
          localDate: '2026-02-01',
          weightKg: 80.5,
          note: 'mañana',
          createdAt: '2026-02-01T08:00:00.000Z',
        },
        {
          id: 2,
          localDate: '2026-02-01',
          weightKg: 79.8,
          note: 'noche',
          createdAt: '2026-02-01T21:00:00.000Z',
        },
        {
          id: 3,
          localDate: '2026-02-02',
          weightKg: 80,
          createdAt: '2026-02-02T08:00:00.000Z',
        },
      ]
    case 'bodyMeasurements':
      return [
        {
          id: 1,
          localDate: '2026-03-01',
          values: { cintura: 84, pecho: 101 },
          createdAt: '2026-03-01T07:00:00.000Z',
        },
        {
          id: 2,
          localDate: '2026-03-01',
          values: { cintura: 82, pecho: 100 },
          createdAt: '2026-03-01T19:00:00.000Z',
        },
        {
          id: 3,
          localDate: '2026-03-02',
          values: { cintura: 82 },
          createdAt: '2026-03-02T08:00:00.000Z',
        },
      ]
    case 'skinfolds':
      return [
        {
          id: 1,
          localDate: '2026-03-03',
          sex: 'male',
          age: 30,
          weightKg: 80,
          sites: { triceps: 12, abdominal: 20 },
          createdAt: '2026-03-03T07:00:00.000Z',
        },
        {
          id: 2,
          localDate: '2026-03-03',
          sex: 'male',
          age: 30,
          weightKg: 79.5,
          sites: { triceps: 10, abdominal: 18 },
          createdAt: '2026-03-03T19:00:00.000Z',
        },
        {
          id: 3,
          localDate: '2026-03-04',
          sex: 'male',
          age: 30,
          weightKg: null,
          sites: { triceps: 11 },
          createdAt: '2026-03-04T08:00:00.000Z',
        },
      ]
    case 'exerciseNotes':
      return [
        {
          exerciseId: 1,
          note: 'Cuidar muñeca.',
          updatedAt: '2026-01-07T09:00:00.000Z',
        },
      ]
    case 'sessionJournals':
      return [
        {
          id: 1,
          workoutId: 1,
          energy: 4,
          sleep: 3,
          mood: 5,
          soreness: 2,
          createdAt: '2026-01-05T11:05:00.000Z',
          ...(version < 15 ? { note: '  buena sesión  ' } : {}),
        },
      ]
    case 'benchmarkResults':
      return [
        {
          id: 1,
          exercise: 'sentadilla',
          weightKg: 120,
          reps: 5,
          e1rm: 140,
          bodyWeightKg: 80,
          testedAt: '2026-04-01T09:00:00.000Z',
        },
      ]
    case 'foods':
      return [
        {
          id: 1,
          name: 'Arroz blanco',
          foodKey: 'arroz-blanco',
          kcal: 130,
          proteinG: 2.7,
          carbsG: 28,
          fatG: 0.3,
          category: 'cereal',
          baseGrams: 100,
          raw: false,
        },
      ]
    case 'mealEntries':
      return [
        {
          id: 1,
          localDate: '2026-04-02',
          mealType: 'almuerzo',
          items: [
            {
              foodId: 1,
              foodKey: 'arroz-blanco',
              grams: 150,
              kcal: 195,
              proteinG: 4.05,
              carbsG: 42,
              fatG: 0.45,
            },
          ],
          note: 'Con ensalada',
          createdAt: '2026-04-02T13:00:00.000Z',
        },
        {
          id: 2,
          localDate: '2026-04-02',
          mealType: 'cena',
          items: [],
          createdAt: '2026-04-02T21:00:00.000Z',
        },
      ]
    case 'supplements':
      return [
        {
          id: 1,
          name: 'Creatina',
          dose: '5 g',
          frequency: 'diario',
          timeOfDay: '08:00',
          active: true,
          createdAt: '2026-01-03T08:00:00.000Z',
          lastCheckedAt: '2026-05-01T08:00:00.000Z',
        },
      ]
    case 'progressPhotos':
      return [
        {
          id: 1,
          localDate: '2026-05-02',
          frontUri: null,
          sideUri: null,
          backUri: null,
          note: 'frente',
          createdAt: '2026-05-02T07:00:00.000Z',
          dataUrl: 'data:image/png;base64,AAAA',
          imageBlob: new Blob(
            [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])],
            { type: 'image/png' },
          ),
        },
        {
          id: 2,
          localDate: '2026-05-03',
          frontUri: 'file:///frente.jpg',
          sideUri: null,
          backUri: null,
          createdAt: '2026-05-03T07:00:00.000Z',
          imageBlob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 5, 6, 7])], {
            type: 'image/jpeg',
          }),
        },
      ]
    case 'workoutTemplates':
      return [
        {
          id: 1,
          name: 'Express',
          description: 'Sesión corta.',
          category: 'express',
          totalMinutes: 15,
          exercises: [
            {
              name: 'Press banca',
              description: '4x8',
              durationSeconds: 300,
              isWarmup: false,
            },
          ],
          isBuiltIn: false,
          createdAt: '2026-05-10T09:00:00.000Z',
        },
      ]
    case 'periodizationPlans':
      return [
        {
          id: 1,
          name: 'Bloque fuerza',
          startDate: '2026-06-01',
          mesocycles: [
            {
              name: 'Acumulación',
              weeks: 4,
              intensityPct: 70,
              volumeMultiplier: 1.2,
            },
          ],
          isActive: true,
          createdAt: '2026-05-20T09:00:00.000Z',
        },
      ]
    case 'dailySteps':
      return [
        {
          id: 1,
          localDate: '2026-06-02',
          steps: 9123,
          distanceKm: 6.4,
          calories: 320,
          source: 'phone',
          syncedAt: '2026-06-02T22:00:00.000Z',
        },
        {
          id: 2,
          localDate: '2026-06-03',
          steps: 4500,
          distanceKm: 3.1,
          calories: 160,
          source: 'manual',
          syncedAt: '2026-06-03T22:00:00.000Z',
        },
      ]
    case 'exerciseAlias':
      return [
        {
          from: 1,
          to: 2,
          reason: 'legacy',
          createdAt: '2026-06-04T09:00:00.000Z',
        },
      ]
    case 'achievementClaims':
      return [
        {
          id: 1,
          uid: makeUid('achievementClaims', 1, 'v7'),
          achievementId: 'diez-mil-dia',
          claimKey: 'diez-mil-dia:day:2026-12-06',
          cycleKey: 'day:2026-12-06',
          earnedLocalDate: '2026-12-06',
          criteriaVersion: '1',
          createdAt: '2026-12-06T10:00:00.000Z',
          updatedAt: '2026-12-06T10:00:00.000Z',
        },
        {
          id: 2,
          uid: makeUid('achievementClaims', 2, 'v7'),
          achievementId: 'racha-siete',
          claimKey: 'racha-siete:streak:2026-12-07',
          cycleKey: 'streak:2026-12-07',
          earnedLocalDate: '2026-12-07',
          criteriaVersion: '1',
          createdAt: '2026-12-07T10:00:00.000Z',
          updatedAt: '2026-12-07T10:00:00.000Z',
        },
      ]
    case 'syncOutbox':
      return [
        {
          seq: 1,
          tableName: 'workouts',
          recordKey: makeUid('workouts', 1, 'v7'),
          uid: makeUid('workouts', 1, 'v7'),
          op: 'upsert',
          clientUpdatedAt: '2026-06-15T12:00:00.000Z',
          status: 'pending',
          attempts: 0,
          createdAt: '2026-06-15T12:00:00.000Z',
        },
      ]
    case 'syncTombstones':
      return [
        {
          tableName: 'workouts',
          recordKey: 'tombstone-1',
          deletedAt: '2026-06-15T12:00:00.000Z',
        },
      ]
    case 'syncCursors':
      return [{ tableName: 'workouts', revision: 3 }]
    case 'syncState':
      return [
        {
          key: 'state',
          deviceId: 'device-1',
          lastSyncAt: '2026-06-15T12:00:00.000Z',
          status: 'idle',
        },
      ]
    case 'wearableDays':
      return [
        {
          id: 1,
          localDate: '2026-06-10',
          sleepStartMs: Date.parse('2026-06-09T23:00:00.000Z'),
          sleepEndMs: Date.parse('2026-06-10T06:30:00.000Z'),
          sleepAsleepMinutes: 420,
          sleepSource: 'com.reloj',
          restingHeartRate: 58,
          restingHeartRateAt: Date.parse('2026-06-10T07:00:00.000Z'),
          restingHeartRateSource: 'com.reloj',
          updatedAt: '2026-06-10T08:00:00.000Z',
        },
      ]
    case 'wearableSessions':
      return [
        {
          id: 1,
          externalId: 's1',
          sessionKey: 'com.reloj:s1',
          startMs: Date.parse('2026-06-10T10:00:00.000Z'),
          endMs: Date.parse('2026-06-10T10:30:00.000Z'),
          localDate: '2026-06-10',
          type: 'walking',
          title: null,
          calories: 120,
          source: 'com.reloj',
          updatedAt: '2026-06-10T11:00:00.000Z',
        },
      ]
    case 'workoutHeartRates':
      return [
        {
          id: 1,
          workoutUid: makeUid('workouts', 1, 'v7'),
          source: 'com.reloj',
          avgBpm: 128,
          maxBpm: 160,
          sampleCount: 12,
          curveKind: 'curve',
          points: [{ t: Date.parse('2026-06-10T10:05:00.000Z'), bpm: 128 }],
          updatedAt: '2026-06-10T11:00:00.000Z',
        },
      ]
    default:
      throw new Error(`sin fixture para la tabla ${table}`)
  }
}

export const fixtureRowsForVersion = (version: number): Record<string, Row[]> => {
  const stores = storesForVersion(version)
  const out: Record<string, Row[]> = {}
  for (const table of Object.keys(stores)) {
    let rows = rowsForTable(table, version)
    if (rows.length === 0) throw new Error(`fixture vacío para ${table} en v${version}`)
    const isOriginal = (ORIGINAL_SYNC_TABLES as readonly string[]).includes(table)
    const isNew = (NEW_SYNCABLE_TABLES as readonly string[]).includes(table)
    if ((version >= 18 && isOriginal) || (version >= 23 && isNew)) {
      rows = withSyncFields(table, rows, version)
    }
    // Una base v23/v24 real ya pasó la migración de identidad y v23 dejó una fila
    // por día en las tablas que v24 vuelve únicas.
    if (version >= 23 && (PER_DAY_TABLES as readonly string[]).includes(table)) {
      rows = dedupeByLocalDate(
        rows as { id?: number; localDate?: string; updatedAt?: string; createdAt?: string }[],
      ).kept as Row[]
    }
    out[table] = rows
  }
  if (version >= 23) {
    // Una base v23/v24 real ya pasó backfillCatalogRefs: los entrenos y el programa
    // del catálogo llevan routineSlug/dayIndex.
    const slugById = new Map(
      (out.routines ?? [])
        .filter((r) => typeof r.id === 'number' && r.id < 10000 && typeof r.slug === 'string')
        .map((r) => [r.id as number, r.slug as string]),
    )
    const dayById = new Map(
      (out.routineDays ?? [])
        .filter((d) => typeof d.id === 'number' && typeof d.dayIndex === 'number')
        .map((d) => [d.id as number, d as { routineId: number; dayIndex: number }]),
    )
    const withCatalogRefs = (table: 'workouts' | 'activeProgram') =>
      (out[table] ?? []).map((row) => {
        const next = { ...row }
        const routineId = next.routineId
        if (typeof routineId === 'number' && routineId < 10000) {
          const slug = slugById.get(routineId)
          if (slug) next.routineSlug ??= slug
          const dayId = next.routineDayId
          if (table === 'workouts' && typeof dayId === 'number' && next.dayIndex === undefined) {
            const day = dayById.get(dayId)
            if (day && day.routineId === routineId) next.dayIndex = day.dayIndex
          }
        }
        return next
      })
    out.workouts = withCatalogRefs('workouts')
    out.activeProgram = withCatalogRefs('activeProgram')
  }
  if (version >= 25) {
    // Una base v25 real ya pasó la migración de singletons y C8.
    const program = (out.activeProgram ?? [])[0]
    if (program && typeof program.createdAt === 'string') program.updatedAt ??= program.createdAt
    const meta = (out.meta ?? []).filter((row) => row.key !== 'profileName')
    meta.push({
      key: 'profileName',
      value: 'Atleta',
      updatedAt: '2026-06-01T09:00:00.000Z',
    })
    const activePlan = (out.periodizationPlans ?? []).find((plan) => plan.isActive === true)
    if (activePlan && typeof activePlan.uid === 'string') {
      meta.push({
        key: META_KEYS['periodization.activeUid'],
        value: activePlan.uid,
        updatedAt: '2026-06-01T09:00:00.000Z',
      })
    }
    out.meta = meta
  }
  return out
}
