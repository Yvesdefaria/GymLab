// @vitest-environment jsdom
// Propósito: El GPS guarda el id de watchPosition, lo limpia al detener y al desmontar, y registra el error de geolocalización en el logger.
// Cubre: Fase 160 T1 (S5)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

const loggerError = vi.hoisted(() => vi.fn())

vi.mock('@/lib/logger', () => ({ logger: { error: loggerError } }))
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' } }))

import { useCardioTracking } from '@/hooks/useCardioTracking'

const WATCH_ID = 17
let watchPosition: ReturnType<typeof vi.fn>
let clearWatch: ReturnType<typeof vi.fn>
let originalGeolocation: PropertyDescriptor | undefined

const installGeolocation = () => {
  watchPosition = vi.fn(() => WATCH_ID)
  clearWatch = vi.fn()
  originalGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation')
  Object.defineProperty(navigator, 'geolocation', {
    value: { watchPosition, clearWatch },
    configurable: true,
  })
}

const removeGeolocation = () => {
  if (originalGeolocation) {
    Object.defineProperty(navigator, 'geolocation', originalGeolocation)
  } else {
    delete (navigator as unknown as { geolocation?: unknown }).geolocation
  }
}

const renderTracker = () =>
  renderHook(() => useCardioTracking({ exerciseMet: 8, weightKg: 70 }))

beforeEach(() => {
  installGeolocation()
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  removeGeolocation()
})

describe('useCardioTracking — watcher GPS', () => {
  it('guarda el id del watcher y lo limpia al detener', () => {
    const { result } = renderTracker()

    act(() => result.current.start('gps'))
    expect(watchPosition).toHaveBeenCalledTimes(1)

    act(() => {
      result.current.stop()
    })
    expect(clearWatch).toHaveBeenCalledWith(WATCH_ID)
  })

  it('limpia el watcher al desmontar', () => {
    const { result, unmount } = renderTracker()

    act(() => result.current.start('gps'))
    unmount()
    expect(clearWatch).toHaveBeenCalledWith(WATCH_ID)
  })

  it('registra el error del callback de geolocalización en el logger', () => {
    const { result } = renderTracker()

    act(() => result.current.start('gps'))
    const onError = watchPosition.mock.calls[0][1] as (error: unknown) => void
    const error = { code: 1, message: 'denied' }
    act(() => onError(error))

    expect(loggerError).toHaveBeenCalledWith('cardio', expect.any(String), { error })
    act(() => {
      result.current.stop()
    })
  })

  it('no limpia ningún watcher cuando el modo no es gps', () => {
    const { result, unmount } = renderTracker()

    act(() => result.current.start('manual'))
    act(() => {
      result.current.stop()
    })
    unmount()

    expect(watchPosition).not.toHaveBeenCalled()
    expect(clearWatch).not.toHaveBeenCalled()
  })
})
