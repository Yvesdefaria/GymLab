// @vitest-environment jsdom
// Propósito: Convención del repo: se testea la lógica pura exportada del hook (el glue React se cubre con la regresión e2e); acá la decisión es «¿el onboarding ya quedó atrás?».
// Cubre: F135.7
// Convención del repo: se testea la lógica pura exportada del hook (el glue React se
// cubre con la regresión e2e); acá la decisión es «¿el onboarding ya quedó atrás?».
// F135.7: se suma el cableado del host (arranque único y refresco al volver a primer
// plano) porque /pasos convive con el servicio en vivo del widget.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

const {
  nativeState,
  onboardingState,
  runStartupSpy,
  refreshSpy,
  resetCachesSpy,
  wearableStartupSpy,
  wearableForegroundSpy,
  addListenerCalls,
  addListenerImplRef,
} = vi.hoisted(() => ({
  nativeState: { value: true },
  onboardingState: { done: undefined as boolean | undefined, workoutCount: 0 },
  runStartupSpy: vi.fn(async () => undefined),
  refreshSpy: vi.fn(async () => undefined),
  resetCachesSpy: vi.fn(),
  wearableStartupSpy: vi.fn(async () => undefined),
  wearableForegroundSpy: vi.fn(async () => undefined),
  addListenerCalls: [] as Array<{ event: string; cb: unknown }>,
  addListenerImplRef: {
    current: (_event: string, _cb: unknown) =>
      Promise.resolve({ remove: async () => undefined }),
  },
}))

vi.mock('@/platform', () => ({
  isNative: () => nativeState.value,
  onAppStateChange: (cb: unknown) => {
    addListenerCalls.push({ event: 'appStateChange', cb })
    return addListenerImplRef.current('appStateChange', cb)
  },
}))
vi.mock('@/hooks/useOnboardingStatus', () => ({
  useOnboardingStatus: () => onboardingState,
}))
vi.mock('@/data/steps/stepsService', () => ({
  stepsService: {
    runStartupHealth: runStartupSpy,
    refreshHealth: refreshSpy,
    resetHealthSyncSessionCaches: resetCachesSpy,
  },
}))
vi.mock('@/hooks/useWearables', () => ({
  runWearableAutoSync: (kind: 'startup' | 'foreground') =>
    kind === 'startup' ? wearableStartupSpy() : wearableForegroundSpy(),
}))
vi.mock('@/data/wearableService', () => ({
  wearableService: {
    runStartup: wearableStartupSpy,
    runForeground: wearableForegroundSpy,
  },
  getWearableStatus: () => 'notConnected',
  getLastWearableResult: () => null,
  subscribeWearableStatus: () => () => undefined,
  subscribeWearableResults: () => () => undefined,
}))

import { useHealthSyncHost, shouldRunStartupSync } from '@/hooks/useHealthSyncHost'

describe('shouldRunStartupSync', () => {
  it('espera a que Dexie resuelva el flag (done undefined) aunque haya workouts', () => {
    expect(shouldRunStartupSync(undefined, 0)).toBe(false)
    expect(shouldRunStartupSync(undefined, 3)).toBe(false)
  })

  it('con el wizard visible (done false y sin workouts) no dispara', () => {
    expect(shouldRunStartupSync(false, 0)).toBe(false)
  })

  it('dispara con el onboarding completado', () => {
    expect(shouldRunStartupSync(true, 0)).toBe(true)
  })

  it('dispara aunque done sea false si ya hay workouts (el wizard ya no aplica)', () => {
    expect(shouldRunStartupSync(false, 2)).toBe(true)
  })
})

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

describe('useHealthSyncHost — arranque y primer plano (F135.7, S3)', () => {
  beforeEach(() => {
    nativeState.value = true
    onboardingState.done = true
    onboardingState.workoutCount = 0
    runStartupSpy.mockReset().mockResolvedValue(undefined)
    refreshSpy.mockReset().mockResolvedValue(undefined)
    resetCachesSpy.mockReset()
    wearableStartupSpy.mockReset().mockResolvedValue(undefined)
    wearableForegroundSpy.mockReset().mockResolvedValue(undefined)
    addListenerCalls.length = 0
    addListenerImplRef.current = () =>
      Promise.resolve({ remove: async () => undefined })
  })

  afterEach(() => {
    cleanup()
  })

  it('espera a que el onboarding resuelva y dispara la sync de arranque una sola vez', async () => {
    onboardingState.done = undefined
    const { rerender } = renderHook(() => useHealthSyncHost())
    await flush()
    expect(runStartupSpy).not.toHaveBeenCalled()

    onboardingState.done = false
    onboardingState.workoutCount = 0
    rerender()
    await flush()
    expect(runStartupSpy).not.toHaveBeenCalled()

    onboardingState.done = true
    rerender()
    await flush()
    expect(runStartupSpy).toHaveBeenCalledTimes(1)

    onboardingState.workoutCount = 3
    rerender()
    await flush()
    expect(runStartupSpy).toHaveBeenCalledTimes(1)
  })

  it('con workouts y done false también dispara el arranque una sola vez', async () => {
    onboardingState.done = false
    onboardingState.workoutCount = 2
    const { rerender } = renderHook(() => useHealthSyncHost())
    await flush()
    expect(runStartupSpy).toHaveBeenCalledTimes(1)

    onboardingState.workoutCount = 5
    rerender()
    await flush()
    expect(runStartupSpy).toHaveBeenCalledTimes(1)
  })

  it('al volver a primer plano invalida la caché de sesión y refresca; en segundo plano no', async () => {
    renderHook(() => useHealthSyncHost())
    await flush()
    expect(addListenerCalls).toEqual([
      { event: 'appStateChange', cb: expect.any(Function) },
    ])
    const onState = addListenerCalls[0].cb as (state: { isActive: boolean }) => void

    await act(async () => {
      onState({ isActive: false })
    })
    await flush()
    expect(resetCachesSpy).not.toHaveBeenCalled()
    expect(refreshSpy).not.toHaveBeenCalled()

    await act(async () => {
      onState({ isActive: true })
    })
    await flush()
    expect(resetCachesSpy).toHaveBeenCalledTimes(1)
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(resetCachesSpy.mock.invocationCallOrder[0]).toBeLessThan(
      refreshSpy.mock.invocationCallOrder[0],
    )
  })

  it('en web no registra el listener de primer plano', async () => {
    nativeState.value = false
    renderHook(() => useHealthSyncHost())
    await flush()
    await flush()
    expect(addListenerCalls).toEqual([])
    expect(wearableStartupSpy).not.toHaveBeenCalled()
  })

  it('reutiliza el host para el sync wearable en arranque y foreground (auto, sin tocar pasos)', async () => {
    renderHook(() => useHealthSyncHost())
    await flush()
    await flush()
    expect(runStartupSpy).toHaveBeenCalledTimes(1)
    expect(wearableStartupSpy).toHaveBeenCalledTimes(1)
    const onState = addListenerCalls[0].cb as (state: { isActive: boolean }) => void
    await act(async () => {
      onState({ isActive: false })
    })
    expect(wearableForegroundSpy).not.toHaveBeenCalled()
    await act(async () => {
      onState({ isActive: true })
    })
    await flush()
    await flush()
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(wearableForegroundSpy).toHaveBeenCalledTimes(1)
  })

  it('el cleanup quita el listener de primer plano', async () => {
    const remove = vi.fn(async () => undefined)
    addListenerImplRef.current = () => Promise.resolve({ remove })
    const { unmount } = renderHook(() => useHealthSyncHost())
    await flush()

    unmount()
    await flush()
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('un addListener que rechaza no escapa como unhandled rejection (ni al montar ni en el cleanup)', async () => {
    const rejections: unknown[] = []
    const onRejection = (reason: unknown) => {
      rejections.push(reason)
    }
    process.on('unhandledRejection', onRejection)
    try {
      addListenerImplRef.current = () => Promise.reject(new Error('addListener caído'))
      const { unmount } = renderHook(() => useHealthSyncHost())
      await flush()
      // Tick real para que Node emita `unhandledRejection` si la cadena rechazó sin catch.
      await new Promise((resolve) => setTimeout(resolve, 10))
      unmount()
      await flush()
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(rejections).toEqual([])
      expect(addListenerCalls.map((call) => call.event)).toEqual(['appStateChange'])
    } finally {
      process.off('unhandledRejection', onRejection)
    }
  })
})
