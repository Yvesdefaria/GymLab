// @vitest-environment jsdom
// Propósito: Al terminar, la captura de pulso en vivo (incluidas muestras aún no persistidas) se toma antes del reset/unmount, se guarda después de la transacción y un chunk que nunca resuelve no bloquea el resumen.
// Cubre: Fase 161 T8b (S10, revisión de arranque) · Ejecutar: npx vitest run tests/unit/hooks/entrenamiento/finishSavesLiveHeartRate.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
})

const spies = vi.hoisted(() => ({
  save: vi.fn(),
  completeHeartRate: vi.fn(),
}))

vi.mock('@/data/workoutSession', () => ({
  saveWorkoutSession: spies.save,
}))
vi.mock('@/data/liveHeartRateWorkout', () => ({
  completeLiveHeartRateWorkout: spies.completeHeartRate,
}))

import { useFinishWorkout } from '@/hooks/useFinishWorkout'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import {
  LIVE_HEART_RATE_CAPTURE_STORAGE_KEY,
  registerLiveHeartRateCaptureTaker,
} from '@/lib/liveHeartRateCaptureStorage'
import { encodeLiveHeartRateCapture } from '@/data/liveHeartRateCapture'
import { appendLiveSamplesToCapture, startLiveCapture } from '@/domain/liveHeartRate'
import { LIVE_HEART_RATE_SAVE_WAIT_MS } from '@/hooks/useFinishWorkout'

const START_ISO = '2026-12-24T10:00:00.000Z'

const savingsResult = {
  workoutId: 42,
  totalVolume: 100,
  bodyweightReps: 0,
  exerciseCount: 1,
  completedSets: 1,
  totalSets: 1,
  durationMin: 1,
  prCount: 0,
  skippedSets: 0,
}

const rawCapture = (bpm = 133): string => {
  const capture = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
    { seq: 1, t: Date.now(), bpm },
  ])
  return encodeLiveHeartRateCapture(capture)
}

const seedActive = () => {
  useActiveWorkoutStore.setState({
    startedAt: START_ISO,
    routineId: null,
    routineDayId: null,
    sessionNote: '',
    exercises: [
      {
        exerciseId: 1,
        exerciseName: 'Press banca',
        sets: [
          {
            id: 's1',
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
  })
}

let unregisterTaker: (() => void) | undefined

beforeEach(() => {
  memory.clear()
  unregisterTaker = undefined
  spies.save.mockReset().mockResolvedValue(savingsResult)
  spies.completeHeartRate.mockReset().mockResolvedValue(undefined)
  useActiveWorkoutStore.getState().reset()
})

afterEach(() => {
  unregisterTaker?.()
  cleanup()
  memory.clear()
  useActiveWorkoutStore.getState().reset()
})

describe('useFinishWorkout + pulso en vivo', () => {
  it('toma la captura en memoria antes del reset, la guarda tras la transacción y limpia la clave', async () => {
    seedActive()
    const latest = rawCapture(133)
    const oldPersisted = rawCapture(101)
    // Persistencia vieja (hace >30 s) vs. captura viva del servicio con muestras nuevas.
    localStorage.setItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY, oldPersisted)
    const taker = vi.fn((startedAt: string) => (startedAt === START_ISO ? latest : null))
    unregisterTaker = registerLiveHeartRateCaptureTaker(taker)

    const { result } = renderHook(() => useFinishWorkout([]))
    let saved: unknown
    await act(async () => {
      saved = await result.current()
    })
    expect(saved).toBe(savingsResult)
    expect(taker).toHaveBeenCalledWith(START_ISO)
    expect(spies.completeHeartRate).toHaveBeenCalledWith(42, { captureRaw: latest })
    expect(spies.save.mock.invocationCallOrder[0]).toBeLessThan(
      spies.completeHeartRate.mock.invocationCallOrder[0],
    )
    expect(localStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBeNull()
    expect(useActiveWorkoutStore.getState().startedAt).toBeNull()
  })

  it('si el chunk de guardado nunca resuelve, espera acotado y el resumen aparece igual', async () => {
    seedActive()
    const latest = rawCapture()
    localStorage.setItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY, latest)
    spies.completeHeartRate.mockReturnValueOnce(new Promise(() => {}))

    const { result } = renderHook(() => useFinishWorkout([]))
    const started = Date.now()
    let saved: unknown
    await act(async () => {
      saved = await result.current()
    })
    const elapsed = Date.now() - started
    expect(saved).toBe(savingsResult)
    expect(elapsed).toBeLessThan(LIVE_HEART_RATE_SAVE_WAIT_MS + 800)
    expect(elapsed).toBeGreaterThanOrEqual(LIVE_HEART_RATE_SAVE_WAIT_MS - 50)
    expect(spies.completeHeartRate).toHaveBeenCalledWith(42, { captureRaw: latest })
    expect(useActiveWorkoutStore.getState().startedAt).toBeNull()
  })

  it('si la transacción del entreno falla no toma ni guarda pulso', async () => {
    seedActive()
    const latest = rawCapture()
    localStorage.setItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY, latest)
    spies.save.mockRejectedValueOnce(new Error('db llena'))
    const { result } = renderHook(() => useFinishWorkout([]))
    await act(async () => {
      await expect(result.current()).rejects.toThrow('db llena')
    })
    expect(spies.completeHeartRate).not.toHaveBeenCalled()
    expect(localStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBe(latest)
    expect(useActiveWorkoutStore.getState().startedAt).not.toBeNull()
  })

  it('sin captura no carga el chunk de guardado ni falla', async () => {
    seedActive()
    const { result } = renderHook(() => useFinishWorkout([]))
    await act(async () => {
      await result.current()
    })
    expect(spies.completeHeartRate).not.toHaveBeenCalled()
    expect(useActiveWorkoutStore.getState().startedAt).toBeNull()
  })
})
