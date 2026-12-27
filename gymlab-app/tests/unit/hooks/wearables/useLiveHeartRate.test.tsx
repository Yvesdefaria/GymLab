// @vitest-environment jsdom
// Propósito: Hook de pulso en vivo: arranca al montar, para en segundo plano y al desmontar, y pair/unpair respetan la guardia de solo lectura.
// Cubre: Fase 161 T8b (S10, S11) · Ejecutar: npx vitest run tests/unit/hooks/wearables/useLiveHeartRate.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type {
  LiveConnectedList,
  LiveConnectedPairResult,
  LiveHeartRateSnapshot,
} from '@/domain/liveHeartRate'

const hoisted = vi.hoisted(() => {
  const guard = { allow: true }
  const snapshot: LiveHeartRateSnapshot = {
    statusKnown: true,
    supported: true,
    bluetoothOn: true,
    permission: true,
    device: null,
    state: 'idle',
    active: true,
    bpm: null,
    stale: false,
    lastSampleAt: null,
  }
  const listeners = new Set<(next: LiveHeartRateSnapshot) => void>()
  const service = {
    getSnapshot: vi.fn(() => snapshot),
    subscribe: vi.fn((listener: (next: LiveHeartRateSnapshot) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }),
    startWorkout: vi.fn(async () => undefined),
    startTest: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    stopWorkout: vi.fn(async () => undefined),
    stopTest: vi.fn(async () => undefined),
    reconnect: vi.fn(async () => undefined),
    pairDevice: vi.fn(async () => ({ result: 'paired' as const, device: { name: 'HR' } })),
    listConnectedDevices: vi.fn(async (): Promise<LiveConnectedList | null> => null),
    pairConnected: vi.fn(async (): Promise<LiveConnectedPairResult> => ({ result: 'paired', device: { name: '' } })),
    unpairDevice: vi.fn(async () => undefined),
  }
  return { guard, snapshot, service, listeners }
})

vi.mock('@/data/liveHeartRateService', () => ({ liveHeartRateService: hoisted.service }))
vi.mock('@/data/readOnlyGuard', () => ({ guardUserDataWrite: () => hoisted.guard.allow }))
vi.mock('@/platform', () => ({
  isNative: () => false,
  onAppStateChange: async () => ({ remove: () => undefined }),
}))

const { useLiveHeartRateTest } = await import('@/hooks/useLiveHeartRate')

const setVisibility = (value: 'hidden' | 'visible'): void => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => value,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  hoisted.guard.allow = true
  for (const spy of Object.values(hoisted.service)) spy.mockClear()
  setVisibility('visible')
})

afterEach(() => {
  cleanup()
  setVisibility('visible')
})

describe('useLiveHeartRateTest', () => {
  it('arranca visible, para en segundo plano y al desmontar', async () => {
    const { result, unmount } = renderHook(() => useLiveHeartRateTest())
    await waitFor(() => expect(hoisted.service.startTest).toHaveBeenCalled())
    expect(result.current.snapshot.supported).toBe(true)

    act(() => setVisibility('hidden'))
    expect(hoisted.service.stopTest).toHaveBeenCalled()
    const stops = hoisted.service.stopTest.mock.calls.length
    act(() => setVisibility('visible'))
    await waitFor(() =>
      expect(hoisted.service.startTest.mock.calls.length).toBeGreaterThan(1),
    )
    expect(hoisted.service.stopTest.mock.calls.length).toBe(stops)
    unmount()
    expect(hoisted.service.stopTest.mock.calls.length).toBe(stops + 1)
  })

  it('en solo lectura pair y unpair no tocan el servicio; con permiso lo llaman', async () => {
    const { result } = renderHook(() => useLiveHeartRateTest())
    hoisted.guard.allow = false
    await act(async () => {
      expect(await result.current.pair(false)).toBeNull()
      expect(await result.current.unpair()).toBe(false)
    })
    expect(hoisted.service.pairDevice).not.toHaveBeenCalled()
    expect(hoisted.service.unpairDevice).not.toHaveBeenCalled()

    hoisted.guard.allow = true
    await act(async () => {
      expect(await result.current.pair(true)).toEqual({ result: 'paired', device: { name: 'HR' } })
      expect(await result.current.unpair()).toBe(true)
    })
    expect(hoisted.service.pairDevice).toHaveBeenCalledWith(true)
    expect(hoisted.service.unpairDevice).toHaveBeenCalledTimes(1)
  })

  it('listConnectedDevices delega y pairConnected respeta solo lectura y arranca la prueba al emparejar', async () => {
    const { result } = renderHook(() => useLiveHeartRateTest())
    const list = {
      permission: true,
      bluetoothOn: true,
      devices: [{ ref: 'c1', name: 'EF18', heartRate: 'yes' as const }],
    }
    hoisted.service.listConnectedDevices.mockResolvedValueOnce(list)
    await act(async () => {
      expect(await result.current.listConnectedDevices()).toEqual(list)
    })

    hoisted.guard.allow = false
    await act(async () => {
      expect(await result.current.pairConnected('c1')).toBeNull()
    })
    expect(hoisted.service.pairConnected).not.toHaveBeenCalled()

    hoisted.guard.allow = true
    const startsBefore = hoisted.service.startTest.mock.calls.length
    hoisted.service.pairConnected.mockResolvedValueOnce({
      result: 'paired',
      device: { name: '' },
    })
    await act(async () => {
      expect(await result.current.pairConnected('c1')).toEqual({
        result: 'paired',
        device: { name: '' },
      })
    })
    expect(hoisted.service.pairConnected).toHaveBeenCalledWith('c1')
    expect(hoisted.service.startTest.mock.calls.length).toBeGreaterThan(startsBefore)
  })
})
