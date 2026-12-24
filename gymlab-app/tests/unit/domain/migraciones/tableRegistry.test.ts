// Propósito: Paridad del registro único de tablas: oráculo literal independiente de las 33 tablas, listas derivadas y cobertura de handlers de merge.
// Cubre: Fase 160 T5 (S6) · Ejecutar: npx vitest run tests/unit/domain/migraciones/tableRegistry.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { ALL_TABLES } from '@/data/backup'
import {
  EXCLUDED_TABLES,
  MERGE_HANDLER_TABLES,
  MERGED_TABLES,
  planIdentityMerge,
  type TableRows,
} from '@/domain/identityMerge'
import { NEW_SYNCABLE_TABLES, ORIGINAL_SYNC_TABLES, SYNCABLE_TABLES } from '@/domain/syncableTables'
import { PER_DAY_DEDUPE_ON_MIGRATION, PER_DAY_TABLES } from '@/domain/perDayTables'
import { USER_DATA_TABLES } from '@/domain/accountCohort'
import * as registry from '@/domain/tableRegistry'
import { SYNC_STATE_TABLES } from '@/domain/sync'

// Oráculo literal independiente: no se importa de `src` para no volver tautológica la paridad.
const TABLE_ORACLE = [
  'exercises',
  'routines',
  'routineDays',
  'routineItems',
  'workouts',
  'workoutSets',
  'papers',
  'guides',
  'profile',
  'activeProgram',
  'prs',
  'exerciseAlias',
  'meta',
  'socialProfiles',
  'posts',
  'postMedia',
  'bodyWeight',
  'bodyMeasurements',
  'skinfolds',
  'exerciseNotes',
  'dailySteps',
  'sessionJournals',
  'benchmarkResults',
  'foods',
  'mealEntries',
  'supplements',
  'progressPhotos',
  'workoutTemplates',
  'periodizationPlans',
  'achievementClaims',
  'wearableDays',
  'wearableSessions',
  'workoutHeartRates',
] as const

const MERGED_ORACLE = [
  'routines',
  'routineDays',
  'routineItems',
  'foods',
  'workouts',
  'workoutSets',
  'sessionJournals',
  'mealEntries',
  'bodyWeight',
  'bodyMeasurements',
  'skinfolds',
  'dailySteps',
  'benchmarkResults',
  'supplements',
  'workoutTemplates',
  'periodizationPlans',
  'achievementClaims',
  'profile',
  'activeProgram',
  'exerciseNotes',
  'progressPhotos',
  'meta',
  'wearableDays',
  'wearableSessions',
  'workoutHeartRates',
] as const

const EXCLUDED_ORACLE = [
  'exercises',
  'papers',
  'guides',
  'prs',
  'exerciseAlias',
  'socialProfiles',
  'posts',
  'postMedia',
] as const

const ORIGINAL_SYNC_ORACLE = [
  'workouts',
  'workoutSets',
  'routines',
  'routineDays',
  'routineItems',
  'bodyWeight',
  'profile',
] as const

const NEW_SYNCABLE_ORACLE = [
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

const SYNCABLE_ORACLE = [
  ...ORIGINAL_SYNC_ORACLE,
  ...NEW_SYNCABLE_ORACLE,
  'achievementClaims',
] as const

const PER_DAY_ORACLE = ['dailySteps', 'bodyWeight', 'bodyMeasurements', 'skinfolds'] as const
const PER_DAY_DEDUPE_ORACLE = ['bodyWeight', 'bodyMeasurements', 'skinfolds'] as const

const USER_DATA_ORACLE = [
  'workouts',
  'dailySteps',
  'bodyWeight',
  'bodyMeasurements',
  'skinfolds',
  'mealEntries',
  'foods',
  'progressPhotos',
  'sessionJournals',
  'exerciseNotes',
  'benchmarkResults',
  'periodizationPlans',
  'workoutTemplates',
  'posts',
  'wearableDays',
  'wearableSessions',
  'workoutHeartRates',
] as const

const opened: GymLabDB[] = []

const openDb = async (name: string): Promise<GymLabDB> => {
  const d = createDb(name)
  applyMigrations(d)
  await d.open()
  opened.push(d)
  return d
}

afterEach(async () => {
  for (const d of opened.splice(0)) {
    d.close()
    await Dexie.delete(d.name)
  }
})

describe('paridad de listas de tablas (oráculo literal)', () => {
  it('las 33 tablas del schema real coinciden con el oráculo', async () => {
    const real = await openDb('table-registry-schema')
    expect(real.tables.map(({ name }) => name).sort()).toEqual(
      [...TABLE_ORACLE, ...SYNC_STATE_TABLES].sort(),
    )
  })

  it('ALL_TABLES conserva valor y orden del oráculo', () => {
    expect(ALL_TABLES).toEqual(TABLE_ORACLE)
  })

  it('MERGED_TABLES y EXCLUDED_TABLES conservan valor y orden del oráculo', () => {
    expect(MERGED_TABLES).toEqual(MERGED_ORACLE)
    expect(EXCLUDED_TABLES).toEqual(EXCLUDED_ORACLE)
  })

  it('las listas de sync conservan valor y orden del oráculo', () => {
    expect(ORIGINAL_SYNC_TABLES).toEqual(ORIGINAL_SYNC_ORACLE)
    expect(NEW_SYNCABLE_TABLES).toEqual(NEW_SYNCABLE_ORACLE)
    expect(SYNCABLE_TABLES).toEqual(SYNCABLE_ORACLE)
  })

  it('las listas por día y de cohorte conservan valor y orden del oráculo', () => {
    expect(PER_DAY_TABLES).toEqual(PER_DAY_ORACLE)
    expect(PER_DAY_DEDUPE_ON_MIGRATION).toEqual(PER_DAY_DEDUPE_ORACLE)
    expect(USER_DATA_TABLES).toEqual(USER_DATA_ORACLE)
  })
})

describe('registro único de tablas (tableRegistry)', () => {
  it('TABLE_POLICY cubre exactamente las 33 tablas del schema real', async () => {
    const real = await openDb('table-registry-keys')
    expect(Object.keys(registry.TABLE_POLICY).sort()).toEqual([...TABLE_ORACLE].sort())
    expect(Object.keys(registry.TABLE_POLICY).sort())
      .toEqual(
        real.tables
          .map(({ name }) => name)
          .filter((name) => !(SYNC_STATE_TABLES as readonly string[]).includes(name))
          .sort(),
      )
  })

  it('las listas derivadas del registro conservan valor y orden del oráculo', () => {
    expect(registry.ALL_TABLES).toEqual(TABLE_ORACLE)
    expect(registry.MERGED_TABLES).toEqual(MERGED_ORACLE)
    expect(registry.EXCLUDED_TABLES).toEqual(EXCLUDED_ORACLE)
    expect(registry.ORIGINAL_SYNC_TABLES).toEqual(ORIGINAL_SYNC_ORACLE)
    expect(registry.NEW_SYNCABLE_TABLES).toEqual(NEW_SYNCABLE_ORACLE)
    expect(registry.SYNCABLE_TABLES).toEqual(SYNCABLE_ORACLE)
    expect(registry.PER_DAY_TABLES).toEqual(PER_DAY_ORACLE)
    expect(registry.PER_DAY_DEDUPE_ON_MIGRATION).toEqual(PER_DAY_DEDUPE_ORACLE)
    expect(registry.USER_DATA_TABLES).toEqual(USER_DATA_ORACLE)
  })

  it('cada tabla fusionada tiene handler y el pipeline conserva el orden', () => {
    expect(MERGE_HANDLER_TABLES).toEqual(MERGED_ORACLE)
    expect(MERGED_TABLES).toEqual(MERGED_ORACLE)
  })

  it('la política de siembra coincide con el oráculo de reseeder y suplementos', () => {
    const reseederOracle = [
      'exercises',
      'routines',
      'routineDays',
      'routineItems',
      'papers',
      'guides',
      'meta',
      'profile',
    ]
    const seededTables = Object.entries(registry.TABLE_POLICY)
      .filter(([, policy]) => policy.seeded === 'reseeder')
      .map(([name]) => name)
      .sort()
    expect(seededTables).toEqual([...reseederOracle].sort())
    const onDemand = Object.entries(registry.TABLE_POLICY)
      .filter(([, policy]) => policy.seeded === 'onDemand')
      .map(([name]) => name)
    expect(onDemand).toEqual(['supplements'])
  })

  it('planIdentityMerge procesa cada tabla fusionada con una fila mínima', () => {
    const OLD = '2026-01-01T00:00:00.000Z'
    const routine = { id: 10000, isCustom: true, uid: 'r', updatedAt: OLD }
    const day = { id: 10000, routineId: 10000, dayIndex: 0, uid: 'd', updatedAt: OLD }
    const workout = { id: 1, routineId: null, uid: 'w', localDate: '2026-01-01', updatedAt: OLD }
    const perDay = (uid: string) => ({ id: 1, uid, localDate: '2026-01-01', updatedAt: OLD })
    const fixtures: Record<string, TableRows> = {
      routines: { routines: [routine] },
      routineDays: { routines: [routine], routineDays: [day] },
      routineItems: {
        routines: [routine],
        routineDays: [day],
        routineItems: [{ id: 10000, routineDayId: 10000, exerciseId: 5, uid: 'i', updatedAt: OLD }],
      },
      foods: { foods: [{ id: 1, uid: 'f', foodKey: 'f1', updatedAt: OLD }] },
      workouts: { workouts: [workout] },
      workoutSets: {
        workouts: [workout],
        workoutSets: [{ id: 1, workoutId: 1, exerciseId: 5, uid: 's', updatedAt: OLD }],
      },
      sessionJournals: {
        workouts: [workout],
        sessionJournals: [{ id: 1, workoutId: 1, uid: 'j', updatedAt: OLD }],
      },
      mealEntries: {
        mealEntries: [{ id: 1, uid: 'm', localDate: '2026-01-01', items: [], updatedAt: OLD }],
      },
      bodyWeight: { bodyWeight: [perDay('bw')] },
      bodyMeasurements: { bodyMeasurements: [perDay('bm')] },
      skinfolds: { skinfolds: [perDay('sf')] },
      dailySteps: { dailySteps: [perDay('ds')] },
      benchmarkResults: { benchmarkResults: [{ id: 1, uid: 'br', updatedAt: OLD }] },
      supplements: { supplements: [{ id: 1, uid: 'sup', name: 'Creatina', updatedAt: OLD }] },
      workoutTemplates: {
        workoutTemplates: [{ id: 1, uid: 'wt', isBuiltIn: false, updatedAt: OLD }],
      },
      periodizationPlans: {
        periodizationPlans: [{ id: 1, uid: 'pp', isActive: false, updatedAt: OLD }],
      },
      achievementClaims: { achievementClaims: [{ id: 1, claimKey: 'c1', updatedAt: OLD }] },
      profile: { profile: [{ id: 1, uid: 'p', updatedAt: OLD }] },
      activeProgram: {
        activeProgram: [{ id: 1, createdAt: OLD, updatedAt: OLD, routineId: null }],
      },
      exerciseNotes: { exerciseNotes: [{ exerciseId: 5, uid: 'en', updatedAt: OLD }] },
      progressPhotos: {
        progressPhotos: [{ id: 1, localDate: '2026-01-01', createdAt: OLD, updatedAt: OLD }],
      },
      meta: { meta: [{ key: 'stepsGoal', value: '8000' }] },
      wearableDays: {
        wearableDays: [
          { id: 1, localDate: '2026-01-01', sleepAsleepMinutes: 420, sleepSource: 'pkg', updatedAt: OLD },
        ],
      },
      wearableSessions: {
        wearableSessions: [
          { id: 1, externalId: 's1', sessionKey: 'pkg:s1', source: 'pkg', updatedAt: OLD },
        ],
      },
      workoutHeartRates: {
        workoutHeartRates: [{ id: 1, workoutUid: 'w', avgBpm: 120, updatedAt: OLD }],
      },
    }
    expect(Object.keys(fixtures).sort()).toEqual([...MERGED_ORACLE].sort())
    for (const [table, source] of Object.entries(fixtures)) {
      const plan = planIdentityMerge(source, {})
      expect(plan.blockers, table).toEqual([])
      const touched = (plan.writes[table]?.length ?? 0) > 0 || (plan.counts[table]?.inserted ?? 0) > 0
      expect(touched, table).toBe(true)
    }
  })
})

describe('tableRegistry — números de orden', () => {
  it('ninguna secuencia de orden repite un número (el compilador no lo detecta)', async () => {
    const { TABLE_POLICY } = await import('@/domain/tableRegistry')
    const policies = Object.values(TABLE_POLICY)
    const seq = (values: Array<number | null | undefined>) =>
      values.filter((v): v is number => typeof v === 'number').sort((a, b) => a - b)
    const check = (values: number[]) => expect(new Set(values).size).toBe(values.length)
    check(seq(policies.map((p) => p.mergeOrder)))
    check(seq(policies.map((p) => p.perDay?.order)))
    check(seq(policies.map((p) => p.userDataOrder)))
    for (const group of new Set(policies.map((p) => p.sync?.group).filter(Boolean))) {
      check(seq(policies.filter((p) => p.sync?.group === group).map((p) => p.sync?.order)))
    }
  })
})

