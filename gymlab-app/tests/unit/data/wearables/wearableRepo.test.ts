// Propósito: Repositorio wearable Dexie: upsert idempotente por día/sesión/workout, campos de sueño y reposo independientes, borrado en cascada al borrar un workout y cero entradas de outbox (no sincroniza).
// Cubre: Fase 161 T4 (S4, S6, S7) · Ejecutar: npx vitest run tests/unit/data/wearables/wearableRepo.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { wearableRepo } from '@/data/repositories/facades/wearables'
import { workoutRepo } from '@/data/repositories/facades/workouts'
import { deleteWorkoutSession } from '@/data/workoutDeletion'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { SYNC_CAPTURE_TABLES } from '@/domain/sync'
import { SYNCABLE_TABLES } from '@/domain/tableRegistry'
import { clearSyncState, closeOpened, openAccountDb } from '../../../helpers/sincronizacion/syncDb'

const DB_NAME = 'GymLabDB'
const T1 = '2026-12-22T08:00:00.000Z'

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
}

const dayPatch = (over: Record<string, unknown> = {}) => ({
  localDate: '2026-12-21',
  sleepStartMs: 1_000,
  sleepEndMs: 2_000,
  sleepAsleepMinutes: 440,
  sleepSource: 'com.reloj.a',
  ...over,
})

const session = (over: Record<string, unknown> = {}) => ({
  externalId: 's1',
  sessionKey: 'com.reloj.a:s1',
  startMs: new Date(2026, 11, 21, 10, 0).getTime(),
  endMs: new Date(2026, 11, 21, 11, 0).getTime(),
  localDate: '2026-12-21',
  type: 'strength_training',
  title: 'Pesas',
  calories: 220,
  source: 'com.reloj.a',
  ...over,
})

const heartRate = (over: Record<string, unknown> = {}) => ({
  workoutUid: 'w-uid-1',
  source: 'com.reloj.a',
  avgBpm: 128,
  maxBpm: 160,
  sampleCount: 24,
  curveKind: 'curve' as const,
  points: [
    { t: 1_000, bpm: 120 },
    { t: 2_000, bpm: 160 },
  ],
  ...over,
})

beforeEach(async () => {
  await reset()
  await db.open()
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
  await reset()
})

describe('wearableRepo — días', () => {
  it('guarda sueño y pulso en reposo del día sin mezclarlos ni pisarse', async () => {
    expect(await wearableRepo.upsertDays([dayPatch()])).toBe(1)
    const second = await wearableRepo.upsertDays([
      {
        localDate: '2026-12-21',
        restingHeartRate: 57,
        restingHeartRateAt: 1_500,
        restingHeartRateSource: 'com.reloj.b',
      },
    ])
    expect(second).toBe(1)
    const day = await wearableRepo.getDay('2026-12-21')
    expect(day).toMatchObject({
      localDate: '2026-12-21',
      sleepAsleepMinutes: 440,
      sleepSource: 'com.reloj.a',
      restingHeartRate: 57,
      restingHeartRateAt: 1_500,
      restingHeartRateSource: 'com.reloj.b',
    })
    expect(day?.updatedAt).toBeTruthy()
  })

  it('campos ausentes/null no borran sueño ni reposo guardados, y un reread peor no pisa el mejor', async () => {
    await wearableRepo.upsertDays([dayPatch()])
    await wearableRepo.upsertDays([
      {
        localDate: '2026-12-21',
        restingHeartRate: 57,
        restingHeartRateAt: 1_500,
        restingHeartRateSource: 'com.reloj.b',
      },
    ])
    const before = await wearableRepo.getDay('2026-12-21')
    expect(
      await wearableRepo.upsertDays([
        {
          localDate: '2026-12-21',
          sleepStartMs: null,
          sleepEndMs: null,
          sleepAsleepMinutes: null,
          sleepSource: null,
          restingHeartRate: null,
          restingHeartRateAt: null,
          restingHeartRateSource: null,
        },
      ]),
    ).toBe(0)
    expect(await wearableRepo.getDay('2026-12-21')).toEqual(before)

    // Un sueño más corto (o un registro de reposo anterior) no reemplaza al guardado.
    expect(
      await wearableRepo.upsertDays([
        { localDate: '2026-12-21', sleepAsleepMinutes: 300, sleepSource: 'com.reloj.c' },
        {
          localDate: '2026-12-21',
          restingHeartRate: 50,
          restingHeartRateAt: 1_000,
          restingHeartRateSource: 'com.reloj.c',
        },
      ]),
    ).toBe(0)
    expect(await wearableRepo.getDay('2026-12-21')).toEqual(before)
    expect(
      await wearableRepo.upsertDays([
        { localDate: '2026-12-21', sleepAsleepMinutes: 460, sleepSource: 'com.reloj.c' },
      ]),
    ).toBe(1)
    expect((await wearableRepo.getDay('2026-12-21'))?.sleepAsleepMinutes).toBe(460)
  })

  it('releer el mismo dato no escribe ni mueve updatedAt', async () => {
    await wearableRepo.upsertDays([dayPatch()])
    const before = await wearableRepo.getDay('2026-12-21')
    expect(await wearableRepo.upsertDays([dayPatch()])).toBe(0)
    const after = await wearableRepo.getDay('2026-12-21')
    expect(after).toEqual(before)

    expect(await wearableRepo.upsertDays([dayPatch({ sleepAsleepMinutes: 450 })])).toBe(1)
    const changed = await wearableRepo.getDay('2026-12-21')
    expect(changed?.id).toBe(before?.id)
    expect(changed?.sleepAsleepMinutes).toBe(450)
    expect(changed?.updatedAt).toBeTruthy()
  })
})

describe('wearableRepo — sesiones del reloj y pulso por entreno', () => {
  it('upsert de sesiones es idempotente por sessionKey y actualiza si cambia el contenido', async () => {
    expect(await wearableRepo.upsertSessions([session()])).toBe(1)
    const first = await wearableRepo.getSessionByKey('com.reloj.a:s1')
    expect(await wearableRepo.upsertSessions([session()])).toBe(0)
    expect(await wearableRepo.getSessionByKey('com.reloj.a:s1')).toEqual(first)

    expect(await wearableRepo.upsertSessions([session({ calories: 250 })])).toBe(1)
    const changed = await wearableRepo.getSessionByKey('com.reloj.a:s1')
    expect(changed?.id).toBe(first?.id)
    expect(changed?.calories).toBe(250)
  })

  it('calorías null o sin permiso no borran unas calorías ya conocidas de la misma sesión', async () => {
    await wearableRepo.upsertSessions([session({ calories: 210 })])
    const before = await wearableRepo.getSessionByKey('com.reloj.a:s1')
    expect(await wearableRepo.upsertSessions([session({ calories: null })])).toBe(0)
    expect(await wearableRepo.getSessionByKey('com.reloj.a:s1')).toEqual(before)
    expect(await wearableRepo.upsertSessions([session({ calories: 0 })])).toBe(1)
    expect((await wearableRepo.getSessionByKey('com.reloj.a:s1'))?.calories).toBe(0)
  })

  it('una relectura con menos muestras no reemplaza un resumen de pulso más rico', async () => {
    await wearableRepo.upsertHeartRates([
      heartRate({ sampleCount: 20, maxBpm: 170, avgBpm: 130 }),
    ])
    const before = await wearableRepo.getHeartRateByWorkoutUid('w-uid-1')
    expect(
      await wearableRepo.upsertHeartRates([
        heartRate({ sampleCount: 5, maxBpm: 140, avgBpm: 120 }),
      ]),
    ).toBe(0)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-uid-1')).toEqual(before)

    expect(
      await wearableRepo.upsertHeartRates([
        heartRate({ source: 'com.reloj.b', sampleCount: 25, maxBpm: 180, avgBpm: 132 }),
      ]),
    ).toBe(1)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-uid-1')).toMatchObject({
      source: 'com.reloj.b',
      sampleCount: 25,
      maxBpm: 180,
    })
  })

  it('upsert de pulso por workoutUid es idempotente y conserva el id local', async () => {
    expect(await wearableRepo.upsertHeartRates([heartRate()])).toBe(1)
    const first = await wearableRepo.getHeartRateByWorkoutUid('w-uid-1')
    expect(await wearableRepo.upsertHeartRates([heartRate()])).toBe(0)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-uid-1')).toEqual(first)

    expect(
      await wearableRepo.upsertHeartRates([
        heartRate({ avgBpm: 131, points: [{ t: 1_000, bpm: 131 }] }),
      ]),
    ).toBe(1)
    const changed = await wearableRepo.getHeartRateByWorkoutUid('w-uid-1')
    expect(changed?.id).toBe(first?.id)
    expect(changed?.avgBpm).toBe(131)
    await wearableRepo.deleteHeartRateByWorkoutUid('w-uid-1')
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-uid-1')).toBeUndefined()
  })
})

describe('wearableRepo — cascada al borrar workout', () => {
  const seedWorkout = async (id: number, uid: string) => {
    await db.workouts.add({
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
  }

  it('deleteWorkoutSession borra también la fila de pulso de ese workout', async () => {
    await seedWorkout(1, 'w-uid-1')
    await seedWorkout(2, 'w-uid-2')
    await wearableRepo.upsertHeartRates([
      heartRate({ workoutUid: 'w-uid-1' }),
      heartRate({ workoutUid: 'w-uid-2' }),
    ])

    await deleteWorkoutSession(1)

    expect(await db.workouts.get(1)).toBeUndefined()
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-uid-1')).toBeUndefined()
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-uid-2')).toBeDefined()
  })

  it('workoutRepo.delete también borra la fila de pulso aunque se llame directo', async () => {
    await seedWorkout(3, 'w-uid-3')
    await wearableRepo.upsertHeartRates([heartRate({ workoutUid: 'w-uid-3' })])
    await workoutRepo.delete(3)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-uid-3')).toBeUndefined()
  })
})

describe('wearableRepo — fuera de sync', () => {
  it('las tres tablas no son sincronizables ni capturables por la outbox', async () => {
    for (const table of ['wearableDays', 'wearableSessions', 'workoutHeartRates']) {
      expect(SYNCABLE_TABLES as readonly string[]).not.toContain(table)
      expect(SYNC_CAPTURE_TABLES as readonly string[]).not.toContain(table)
    }
  })

  it('escribir en una base de cuenta con captura activa no crea entradas de outbox', async () => {
    setAccountsUiEnabledForTests(true)
    const account = await openAccountDb()
    await account.table('wearableDays').add({
      id: 1,
      localDate: '2026-12-21',
      sleepStartMs: null,
      sleepEndMs: null,
      sleepAsleepMinutes: 400,
      sleepSource: 'com.a',
      restingHeartRate: null,
      restingHeartRateAt: null,
      restingHeartRateSource: null,
      updatedAt: T1,
    })
    await account.table('wearableSessions').add({
      id: 1,
      ...session(),
      updatedAt: T1,
    })
    await account.table('workoutHeartRates').add({
      id: 1,
      ...heartRate(),
      workoutUid: 'w',
      updatedAt: T1,
    })
    expect(await account.table('syncOutbox').count()).toBe(0)
    expect(await account.table('syncTombstones').count()).toBe(0)
    await clearSyncState(account)
  })
})
