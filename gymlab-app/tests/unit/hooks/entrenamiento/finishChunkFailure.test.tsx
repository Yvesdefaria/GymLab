// @vitest-environment jsdom
// Propósito: Si el chunk de guardado del pulso no se puede importar (offline/deploy viejo), terminar el entreno sigue devolviendo el resumen y reseteando la sesión.
// Cubre: Fase 161 T8b (revisión de arranque) · Ejecutar: npx vitest run tests/unit/hooks/entrenamiento/finishChunkFailure.test.tsx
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
}))

vi.mock('@/data/workoutSession', () => ({
  saveWorkoutSession: spies.save,
}))
vi.mock('@/data/liveHeartRateWorkout', () => {
  throw new Error('chunk inaccesible')
})

import { useFinishWorkout } from '@/hooks/useFinishWorkout'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { LIVE_HEART_RATE_CAPTURE_STORAGE_KEY } from '@/lib/liveHeartRateCaptureStorage'
import { encodeLiveHeartRateCapture } from '@/data/liveHeartRateCapture'
import { appendLiveSamplesToCapture, startLiveCapture } from '@/domain/liveHeartRate'

const START_ISO = '2026-12-24T10:00:00.000Z'
const result = {
  workoutId: 7,
  totalVolume: 10,
  bodyweightReps: 0,
  exerciseCount: 1,
  completedSets: 1,
  totalSets: 1,
  durationMin: 1,
  prCount: 0,
  skippedSets: 0,
}

beforeEach(() => {
  memory.clear()
  spies.save.mockReset().mockResolvedValue(result)
  useActiveWorkoutStore.setState({
    startedAt: START_ISO,
    exercises: [
      {
        exerciseId: 1,
        exerciseName: 'Press',
        sets: [
          {
            id: 's1',
            exerciseId: 1,
            exerciseName: 'Press',
            setNumber: 1,
            weightKg: 50,
            reps: 5,
            completed: true,
          },
        ],
      },
    ],
  })
})

afterEach(() => {
  cleanup()
  memory.clear()
  useActiveWorkoutStore.getState().reset()
})

describe('finish con chunk de pulso caído', () => {
  it('no rompe ni bloquea el guardado del entreno', async () => {
    const capture = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
      { seq: 1, t: Date.now(), bpm: 120 },
    ])
    localStorage.setItem(
      LIVE_HEART_RATE_CAPTURE_STORAGE_KEY,
      encodeLiveHeartRateCapture(capture),
    )
    const { result: hook } = renderHook(() => useFinishWorkout([]))
    let saved: unknown
    await act(async () => {
      saved = await hook.current()
    })
    expect(saved).toBe(result)
    expect(useActiveWorkoutStore.getState().startedAt).toBeNull()
  })
})
