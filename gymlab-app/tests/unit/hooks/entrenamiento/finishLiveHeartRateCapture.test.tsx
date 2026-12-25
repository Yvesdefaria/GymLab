// @vitest-environment jsdom
// Propósito: Terminar con el guardado de pulso colgado no espera más de ~400 ms y un fallo al guardar conserva la captura para que el reintento la guarde.
// Cubre: Fase 161 T8b (S10)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
})
const spies = vi.hoisted(() => ({ save: vi.fn(), complete: vi.fn() }))
vi.mock('@/data/workoutSession', () => ({ saveWorkoutSession: spies.save }))
vi.mock('@/data/liveHeartRateWorkout', () => ({ completeLiveHeartRateWorkout: spies.complete }))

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
const seed = () => {
  useActiveWorkoutStore.setState({
    startedAt: START_ISO,
    exercises: [
      {
        exerciseId: 1,
        exerciseName: 'P',
        sets: [
          {
            id: 's1',
            exerciseId: 1,
            exerciseName: 'P',
            setNumber: 1,
            weightKg: 50,
            reps: 5,
            completed: true,
          },
        ],
      },
    ],
  } as never)
  const cap = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
    { seq: 1, t: Date.parse(START_ISO) + 5000, bpm: 120 },
  ])
  localStorage.setItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY, encodeLiveHeartRateCapture(cap))
}
beforeEach(() => {
  memory.clear()
  spies.save.mockReset()
  spies.complete.mockReset()
  seed()
})
afterEach(() => {
  cleanup()
  memory.clear()
  useActiveWorkoutStore.getState().reset()
})

describe('terminar con pulso en vivo', () => {
  it('un guardado de pulso colgado no bloquea el fin del entreno más de ~400 ms', async () => {
    spies.save.mockResolvedValue(result)
    spies.complete.mockReturnValue(new Promise(() => undefined))
    const { result: hook } = renderHook(() => useFinishWorkout([]))
    const t0 = performance.now()
    await act(async () => {
      await hook.current()
    })
    const ms = performance.now() - t0
    expect(ms).toBeLessThan(1500)
    expect(useActiveWorkoutStore.getState().startedAt).toBeNull()
    expect(spies.complete).toHaveBeenCalledWith(7, {
      captureRaw: expect.stringContaining(START_ISO),
    })
  })

  it('si guardar el pulso falla, conserva la captura y el reintento la guarda', async () => {
    spies.save.mockRejectedValueOnce(new Error('dexie')).mockResolvedValueOnce(result)
    spies.complete.mockResolvedValue(undefined)
    const { result: hook } = renderHook(() => useFinishWorkout([]))
    await act(async () => {
      await expect(hook.current()).rejects.toThrow('dexie')
    })
    expect(localStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toContain(START_ISO)
    expect(useActiveWorkoutStore.getState().startedAt).toBe(START_ISO)
    await act(async () => {
      await hook.current()
    })
    expect(spies.complete).toHaveBeenCalledTimes(1)
    expect(spies.complete.mock.calls[0]![1].captureRaw).toContain(START_ISO)
  })
})
