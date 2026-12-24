// Propósito: Consultas de wearables sobre Dexie real: overview con última sesión con pulso, sueño, reposo y entrenos sin pareja; pulso y calorías por workout.
// Cubre: Fase 161 T4 (S4, S6, S7) · Ejecutar: npx vitest run tests/unit/data/wearables/wearableQueries.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { wearableRepo } from '@/data/repositories/facades/wearables'
import { loadWearablesOverview, loadWorkoutHeartRate } from '@/data/wearableQueries'
import { META_KEYS } from '@/domain/metaKeys'
import type { Workout } from '@/domain/types'

const DB_NAME = 'GymLabDB'
const T0 = '2026-12-21T10:00:00.000Z'
const T1 = '2026-12-21T11:00:00.000Z'

const workout = (over: Partial<Workout> & { id: number; uid: string }): Workout => ({
  startedAt: T0,
  finishedAt: T1,
  routineId: null,
  routineDayId: null,
  localDate: '2026-12-21',
  notes: '',
  updatedAt: T1,
  ...over,
})

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
}

beforeEach(async () => {
  await reset()
  await db.open()
})

afterEach(async () => {
  await reset()
})

describe('wearableQueries', () => {
  it('carga el overview desde Dexie con etiqueta caída al paquete y último sync', async () => {
    await db.workouts.add(workout({ id: 1, uid: 'w-1' }))
    await wearableRepo.upsertDays([
      {
        localDate: '2026-12-21',
        sleepStartMs: 1_000,
        sleepEndMs: 2_000,
        sleepAsleepMinutes: 430,
        sleepSource: 'com.reloj',
        restingHeartRate: 56,
        restingHeartRateAt: 1_500,
        restingHeartRateSource: 'com.reloj',
      },
    ])
    await wearableRepo.upsertSessions([
      {
        externalId: 'solo',
        sessionKey: 'com.reloj:solo',
        startMs: Date.parse('2026-12-20T15:00:00.000Z'),
        endMs: Date.parse('2026-12-20T16:00:00.000Z'),
        localDate: '2026-12-20',
        type: 'walking',
        title: null,
        calories: 90,
        source: 'com.reloj',
      },
    ])
    await wearableRepo.upsertHeartRates([
      {
        workoutUid: 'w-1',
        source: 'com.reloj',
        avgBpm: 128,
        maxBpm: 160,
        sampleCount: 12,
        curveKind: 'curve',
        points: [{ t: 1, bpm: 128 }],
      },
    ])
    await db.meta.put({ key: META_KEYS.wearableLastSyncAt, value: JSON.stringify(T1) })

    const overview = await loadWearablesOverview()

    expect(overview.lastUpdatedAt).toBe(T1)
    expect(overview.latestSession?.workout.id).toBe(1)
    expect(overview.latestSession?.heartRate.avgBpm).toBe(128)
    expect(overview.latestSession?.sourceLabel).toBe('com.reloj')
    expect(overview.lastSleep?.asleepMinutes).toBe(430)
    expect(overview.restingHeartRate?.bpm).toBe(56)
    expect(overview.unmatchedWatchSessions).toHaveLength(1)
    expect(overview.unmatchedWatchSessions[0]?.sourceLabel).toBe('com.reloj')
  })

  it('carga pulso y calorías del reloj por id de workout', async () => {
    await db.workouts.add(workout({ id: 7, uid: 'w-7' }))
    await wearableRepo.upsertHeartRates([
      {
        workoutUid: 'w-7',
        source: 'com.reloj',
        avgBpm: 132,
        maxBpm: 170,
        sampleCount: 30,
        curveKind: 'curve',
        points: [{ t: 1, bpm: 132 }],
      },
    ])
    await wearableRepo.upsertSessions([
      {
        externalId: 's1',
        sessionKey: 'com.reloj:s1',
        startMs: Date.parse(T0),
        endMs: Date.parse(T1),
        localDate: '2026-12-21',
        type: 'strength_training',
        title: 'Pesas',
        calories: 210,
        source: 'com.reloj',
      },
    ])

    const view = await loadWorkoutHeartRate(7, {
      getLabels: async () => ({ 'com.reloj': 'FitCloudPro' }),
    })

    expect(view.heartRate).toMatchObject({
      avgBpm: 132,
      maxBpm: 170,
      sampleCount: 30,
      curveKind: 'curve',
      source: 'com.reloj',
      sourceLabel: 'FitCloudPro',
    })
    expect(view.watchCalories).toBe(210)
    expect(view.watchSession).toMatchObject({ id: 's1', calories: 210 })
  })

  it('un workout sin pulso devuelve heartRate null y no falla', async () => {
    await db.workouts.add(workout({ id: 8, uid: 'w-8' }))
    const view = await loadWorkoutHeartRate(8)
    expect(view).toEqual({ heartRate: null, watchCalories: null, watchSession: null })
    expect((await loadWorkoutHeartRate(999)).heartRate).toBeNull()
  })
})
