// Propósito: Las rutas de edición/inicio, descarte y reset del entreno activo limpian la captura de pulso en vivo para que nunca pase a otra sesión.
// Cubre: Fase 161 T8b (S10) · Ejecutar: npx vitest run tests/unit/domain/entrenamiento/liveCaptureCleanup.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value)
  },
  removeItem: (key: string) => {
    memory.delete(key)
  },
  clear: () => {
    memory.clear()
  },
})

const { useActiveWorkoutStore } = await import('@/store/activeWorkoutStore')
const { LIVE_HEART_RATE_CAPTURE_STORAGE_KEY } = await import(
  '@/lib/liveHeartRateCaptureStorage'
)

const seedCapture = () => {
  memory.set(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY, '{"v":1,"s":"2026-12-24T10:00:00.000Z","b":[]}')
}

beforeEach(() => {
  memory.clear()
})

describe('limpieza de captura en el entreno activo', () => {
  it('startWorkout limpia la captura anterior', () => {
    seedCapture()
    useActiveWorkoutStore.getState().startWorkout()
    expect(memory.has(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBe(false)
  })

  it('loadRoutineDay de una rutina limpia la captura anterior', () => {
    seedCapture()
    useActiveWorkoutStore.getState().loadRoutineDay([], 1, 1)
    expect(memory.has(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBe(false)
  })

  it('reset (descartar/salir/terminar) limpia la captura', () => {
    seedCapture()
    useActiveWorkoutStore.getState().reset()
    expect(memory.has(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBe(false)
  })
})
