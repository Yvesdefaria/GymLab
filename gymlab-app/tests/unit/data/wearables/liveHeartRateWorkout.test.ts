// Propósito: Guardado del pulso en vivo al terminar: se asocia al uid del entreno recién creado, usa source live:bluetooth con coveredMinutes, no guarda nombre/MAC y nunca falla ni bloquea el entreno.
// Cubre: Fase 161 T8b (S10) · Ejecutar: npx vitest run tests/unit/data/wearables/liveHeartRateWorkout.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { saveWorkoutSession } from '@/data/workoutSession'
import { wearableRepo } from '@/data/repositories/facades/wearables'
import { completeLiveHeartRateWorkout } from '@/data/liveHeartRateWorkout'
import { saveLiveHeartRateCapture, loadLiveHeartRateCapture, type LiveHeartRateCaptureStorage } from '@/data/liveHeartRateCapture'
import { appendLiveSamplesToCapture, LIVE_HEART_RATE_SOURCE, startLiveCapture } from '@/domain/liveHeartRate'

const NOW = Date.parse('2026-12-24T10:00:00.000Z')
const START_ISO = new Date(NOW).toISOString()
const MIN = 60_000

const memoryStorage = () => {
  const map = new Map<string, string>()
  const storage: LiveHeartRateCaptureStorage & { map: Map<string, string> } = {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
  return storage
}

const snapshot = () => ({
  exercises: [
    {
      exerciseId: 1,
      exerciseName: 'Press banca',
      sets: [
        {
          id: 'set-1',
          exerciseId: 1,
          exerciseName: 'Press banca',
          setNumber: 1,
          weightKg: 80,
          reps: 8,
          completed: true,
        },
      ],
    },
  ],
  startedAt: START_ISO,
  routineId: null,
  routineDayId: null,
})

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}

beforeEach(async () => {
  await reset()
  await db.open()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await reset()
})

describe('completeLiveHeartRateWorkout', () => {
  it('guarda el resumen de la captura en el workout recién creado con source live:bluetooth sin MAC ni nombre', async () => {
    const saved = await saveWorkoutSession(snapshot(), [])
    const workout = await db.workouts.get(saved.workoutId)
    expect(workout?.uid).toBeTruthy()
    const capture = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
      { seq: 1, t: NOW + 1000, bpm: 120 },
      { seq: 2, t: NOW + 10_000, bpm: 140 },
      { seq: 3, t: NOW + MIN, bpm: 130 },
    ])
    const storage = memoryStorage()
    saveLiveHeartRateCapture(storage, capture)

    await completeLiveHeartRateWorkout(saved.workoutId, { storage })

    const row = await wearableRepo.getHeartRateByWorkoutUid(workout!.uid!)
    expect(row).toMatchObject({
      source: LIVE_HEART_RATE_SOURCE,
      avgBpm: 130,
      maxBpm: 140,
      sampleCount: 3,
      coveredMinutes: 2,
    })
    expect(row).not.toHaveProperty('device')
    expect(row).not.toHaveProperty('deviceName')
    expect(row).not.toHaveProperty('mac')
    expect(JSON.stringify(row)).not.toContain('HR Watch')
    expect(loadLiveHeartRateCapture(storage, START_ISO)).toBeNull()
  })

  it('una captura de otra sesión no se asocia a un entreno posterior y se limpia', async () => {
    const oldCapture = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
      { seq: 1, t: NOW + 1000, bpm: 120 },
    ])
    const storage = memoryStorage()
    saveLiveHeartRateCapture(storage, oldCapture)
    const later = await saveWorkoutSession(
      { ...snapshot(), startedAt: new Date(NOW + 2 * 60 * MIN).toISOString() },
      [],
    )
    await completeLiveHeartRateWorkout(later.workoutId, { storage })
    expect(await wearableRepo.getAllHeartRates()).toEqual([])
    expect(loadLiveHeartRateCapture(storage, START_ISO)).toBeNull()
  })

  it('un fallo al guardar el pulso no lanza ni toca el entreno ya guardado', async () => {
    const saved = await saveWorkoutSession(snapshot(), [])
    const workout = await db.workouts.get(saved.workoutId)
    const capture = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
      { seq: 1, t: NOW + 1000, bpm: 120 },
    ])
    const storage = memoryStorage()
    saveLiveHeartRateCapture(storage, capture)
    vi.spyOn(wearableRepo, 'upsertHeartRates').mockRejectedValueOnce(new Error('db rota'))

    await expect(
      completeLiveHeartRateWorkout(saved.workoutId, { storage, fromService: null }),
    ).resolves.toBeUndefined()
    expect(await db.workouts.get(saved.workoutId)).toMatchObject({ uid: workout?.uid })
    expect(await wearableRepo.getAllHeartRates()).toEqual([])
  })
})
