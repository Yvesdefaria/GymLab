// @vitest-environment jsdom
// Propósito: Si el chunk del servicio de pulso no se puede importar, «Salir sin guardar» igual limpia la captura, resetea la sesión y navega al home.
// Cubre: Fase 161 T8b (revisión de arranque) · Ejecutar: npx vitest run tests/unit/hooks/entrenamiento/discardChunkFailure.test.tsx
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
})

const state = vi.hoisted(() => {
  const reset = vi.fn()
  const value = {
    startedAt: '2026-12-24T10:00:00.000Z',
    exercises: [] as unknown[],
    reset,
  }
  return { value }
})

vi.mock('@/store/activeWorkoutStore', () => ({
  useActiveWorkoutStore: Object.assign(
    <T,>(selector: (store: typeof state.value) => T): T => selector(state.value),
    { getState: () => state.value },
  ),
}))
vi.mock('@/data/liveHeartRateService', () => {
  throw new Error('chunk de servicio inaccesible')
})

const { useSessionActions } = await import('@/hooks/activeSession/useSessionActions')
const { LIVE_HEART_RATE_CAPTURE_STORAGE_KEY } = await import(
  '@/lib/liveHeartRateCaptureStorage'
)

afterEach(cleanup)

describe('descartar con chunk de pulso caído', () => {
  it('no lanza, limpia la captura, resetea la sesión y navega', async () => {
    memory.set(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY, '{"v":1,"s":"x","b":[]}')
    const navigate = vi.fn()
    state.value.reset.mockClear()
    const { result } = renderHook(() =>
      useSessionActions({
        settings: {
          keepScreenAwake: false,
          confirmLeaveSession: true,
          restVibrate: false,
          autoStartRest: false,
          loadProgressionPct: 2.5,
          showLoadSuggestion: true,
          units: 'kg',
          showRpe: false,
          showRir: false,
        },
        catalogExercises: [],
        hasActiveSession: true,
        pushUndo: vi.fn(),
        startFreeExercise: vi.fn(async () => undefined),
        navigate,
        t: ((key: string) => key) as never,
        setShowPicker: vi.fn(),
        setShowPlates: vi.fn(),
        setConfirmLeave: vi.fn(),
        setLastCompletedExercise: vi.fn(),
        setShowWarmup: vi.fn(),
      }),
    )
    await act(async () => {
      result.current.confirmLeaveConfirm()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(state.value.reset).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith('/')
    expect(memory.has(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBe(false)
  })
})
