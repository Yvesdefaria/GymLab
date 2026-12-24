// Propósito: Copias y merge-import con wearables: export/restore incluye las tablas nuevas, una copia vieja sin ellas importa sin romper y al fusionar con workouts remapeados el pulso sigue apuntando al uid estable del workout.
// Cubre: Fase 161 T4 (copia de seguridad, identidad) · Ejecutar: npx vitest run tests/unit/data/wearables/wearableBackup.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { exportBackup, importBackup, type BackupFile } from '@/data/backup'
import { applyIdentityMerge } from '@/data/identityMergeApply'
import { wearableRepo } from '@/data/repositories/facades/wearables'

const DB_NAME = 'GymLabDB'
const T1 = '2026-12-21T10:00:00.000Z'

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
}

const workout = (id: number, uid: string) => ({
  id,
  uid,
  startedAt: '2026-12-21T10:00:00.000Z',
  finishedAt: '2026-12-21T11:00:00.000Z',
  routineId: null,
  routineDayId: null,
  localDate: '2026-12-21',
  notes: '',
  updatedAt: T1,
})

const seedWearable = async () => {
  await db.workouts.add(workout(1, 'w-uid-1'))
  await wearableRepo.upsertDays([
    {
      localDate: '2026-12-21',
      sleepStartMs: 1_000,
      sleepEndMs: 2_000,
      sleepAsleepMinutes: 430,
      sleepSource: 'com.reloj.a',
      restingHeartRate: 56,
      restingHeartRateAt: 1_500,
      restingHeartRateSource: 'com.reloj.a',
    },
  ])
  await wearableRepo.upsertSessions([
    {
      externalId: 's1',
      sessionKey: 'com.reloj.a:s1',
      startMs: 10_000,
      endMs: 20_000,
      localDate: '2026-12-21',
      type: 'strength_training',
      title: 'Pesas',
      calories: 210,
      source: 'com.reloj.a',
    },
  ])
  await wearableRepo.upsertHeartRates([
    {
      workoutUid: 'w-uid-1',
      source: 'com.reloj.a',
      avgBpm: 128,
      maxBpm: 160,
      sampleCount: 12,
      curveKind: 'curve',
      points: [{ t: 11_000, bpm: 128 }],
    },
  ])
}

beforeEach(async () => {
  await reset()
  await db.open()
})

afterEach(async () => {
  reset()
})

describe('backup de tablas wearable', () => {
  it('exportBackup incluye las tres tablas y restore las deja igual', async () => {
    await seedWearable()
    const exported = await exportBackup()
    expect(Object.keys(exported.tables)).toEqual(
      expect.arrayContaining(['wearableDays', 'wearableSessions', 'workoutHeartRates']),
    )
    await db.table('wearableDays').clear()
    await db.table('wearableSessions').clear()
    await db.table('workoutHeartRates').clear()

    await importBackup(exported)

    expect((await wearableRepo.getDay('2026-12-21'))?.sleepAsleepMinutes).toBe(430)
    expect((await wearableRepo.getSessionByKey('com.reloj.a:s1'))?.calories).toBe(210)
    expect((await wearableRepo.getHeartRateByWorkoutUid('w-uid-1'))?.maxBpm).toBe(160)
  })

  it('una copia vieja sin tablas wearable importa sin romper y no pierde las locales', async () => {
    await seedWearable()
    const oldBackup: BackupFile = {
      app: 'GymLab',
      version: 1,
      schemaVersion: 24,
      exportedAt: '2026-05-01T00:00:00.000Z',
      tables: {
        meta: [{ key: 'theme', value: 'dark' }],
        foods: [{ id: 1, name: 'Avena', foodKey: 'avena', kcal: 389, proteinG: 17, carbsG: 66, fatG: 7, category: 'cereal' }],
      },
    }
    await expect(importBackup(oldBackup)).resolves.toBe(2)
    expect((await wearableRepo.getDay('2026-12-21'))?.sleepAsleepMinutes).toBe(430)
    expect((await wearableRepo.getSessionByKey('com.reloj.a:s1'))?.calories).toBe(210)
  })
})

describe('merge-import con workouts remapeados', () => {
  it('el pulso se fusiona por uid estable y sigue al workout con id nuevo', async () => {
    await db.workouts.add(workout(1, 'w-dst'))
    const outcome = await applyIdentityMerge(createDexieMaintenance(db), {
      workouts: [workout(5, 'w-src')],
      wearableDays: [
        {
          id: 7,
          localDate: '2026-12-20',
          sleepStartMs: null,
          sleepEndMs: null,
          sleepAsleepMinutes: 420,
          sleepSource: 'com.reloj.a',
          restingHeartRate: null,
          restingHeartRateAt: null,
          restingHeartRateSource: null,
          updatedAt: T1,
        },
      ],
      wearableSessions: [
        {
          id: 8,
          externalId: 's1',
          sessionKey: 'com.reloj.a:s1',
          startMs: 10_000,
          endMs: 20_000,
          localDate: '2026-12-21',
          type: 'walking',
          title: null,
          calories: 100,
          source: 'com.reloj.a',
          updatedAt: T1,
        },
      ],
      workoutHeartRates: [
        {
          id: 9,
          workoutUid: 'w-src',
          source: 'com.reloj.a',
          avgBpm: 130,
          maxBpm: 165,
          sampleCount: 20,
          curveKind: 'sparse',
          points: [{ t: 11_000, bpm: 130 }],
          updatedAt: T1,
        },
      ],
    })
    expect(outcome.status).toBe('merged')
    const mergedWorkout = await db.workouts.where('uid').equals('w-src').first()
    expect(mergedWorkout?.id).toBe(2)
    const hr = await wearableRepo.getHeartRateByWorkoutUid('w-src')
    expect(hr).toMatchObject({ workoutUid: 'w-src', maxBpm: 165 })
    expect(await wearableRepo.getDay('2026-12-20')).toMatchObject({ sleepAsleepMinutes: 420 })
  })
})
