// Propósito: Carreras de captura en vivo: descartar y empezar otro entreno inmediatamente no deja que polls ni volcados tardíos del viejo escriban o resuciten la captura nueva; el reset de fábrica impide que un volcado tardío reescriba la clave tras el wipe.
// Cubre: Fase 161 T8b (revisión de arranque) · Ejecutar: npx vitest run tests/unit/data/wearables/liveHeartRateRace.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLiveHeartRateService } from '@/data/liveHeartRateService'
import { decodeLiveHeartRateCapture } from '@/data/liveHeartRateCapture'
import {
  LIVE_HEART_RATE_CAPTURE_STORAGE_KEY,
  invalidateLiveHeartRateCaptureStorage,
} from '@/lib/liveHeartRateCaptureStorage'
import { performFactoryReset, RESET_LOCAL_STORAGE_KEYS } from '@/data/maintenance/reset'
import type { HeartRateBridge } from '@/data/liveHeartRateBridge'
import type { LiveHeartRateStatus } from '@/domain/liveHeartRate'

const NOW = Date.parse('2026-12-24T10:00:00.000Z')
const OLD_START = new Date(NOW).toISOString()
const NEW_START = new Date(NOW + 60 * 60_000).toISOString()

const PAIRED: LiveHeartRateStatus = {
  supported: true,
  bluetoothOn: true,
  permission: true,
  device: { name: 'HR Watch' },
  state: 'idle',
}

const memoryStorage = () => {
  const map = new Map<string, string>()
  const storage = {
    map,
    getItem: vi.fn((key: string) => map.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void map.set(key, value)),
    removeItem: vi.fn((key: string) => void map.delete(key)),
    clear: () => void map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  }
  return storage
}

const makeBridge = () => ({
  getLiveStatus: vi.fn<HeartRateBridge['getLiveStatus']>(async () => PAIRED),
  pairDevice: vi.fn<HeartRateBridge['pairDevice']>(async () => ({
    result: 'cancelled',
    device: null,
  })),
  listConnectedDevices: vi.fn<HeartRateBridge['listConnectedDevices']>(async () => ({
    permission: true,
    bluetoothOn: true,
    devices: [],
  })),
  pairConnected: vi.fn<HeartRateBridge['pairConnected']>(async () => ({
    result: 'notFound',
    device: null,
  })),
  unpairDevice: vi.fn<HeartRateBridge['unpairDevice']>(async () => ({ device: null })),
  startLive: vi.fn<HeartRateBridge['startLive']>(async () => ({ state: 'connected' })),
  stopLive: vi.fn<HeartRateBridge['stopLive']>(async () => ({ state: 'idle' })),
  readLive: vi.fn<HeartRateBridge['readLive']>(async () => ({
    state: 'connected',
    samples: [],
  })),
})

const fakeLocalStorage = memoryStorage()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  fakeLocalStorage.clear()
  vi.stubGlobal('localStorage', fakeLocalStorage)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('carrera descartar → nuevo entreno', () => {
  it('polls y volcados tardíos del entreno viejo no pisan ni resucitan la captura nueva, y un descarte tardío no la borra', async () => {
    const oldBridge = makeBridge()
    let releaseOldRead: ((value: { state: 'connected'; samples: { seq: number; t: number; bpm: number }[] }) => void) | undefined
    oldBridge.readLive.mockImplementationOnce(async () => ({
      state: 'connected',
      samples: [{ seq: 1, t: NOW, bpm: 120 }],
    }))
    oldBridge.readLive.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseOldRead = resolve
        }),
    )
    oldBridge.readLive.mockImplementation(async () => ({
      state: 'connected',
      samples: [],
    }))
    const oldService = createLiveHeartRateService({
      getBridge: async () => oldBridge,
      storage: fakeLocalStorage,
    })
    await oldService.startWorkout(OLD_START)
    await vi.advanceTimersByTimeAsync(1000) // segundo readLive viejo queda pendiente

    // Descarte síncrono (lo hace el store/hook antes de navegar) y nuevo entreno inmediato.
    invalidateLiveHeartRateCaptureStorage()
    vi.setSystemTime(NOW + 60 * 60_000)
    const newBridge = makeBridge()
    newBridge.readLive
      .mockResolvedValueOnce({
        state: 'connected',
        samples: [{ seq: 1, t: Date.now(), bpm: 150 }],
      })
      .mockResolvedValue({ state: 'connected', samples: [] })
    const newService = createLiveHeartRateService({
      getBridge: async () => newBridge,
      storage: fakeLocalStorage,
    })
    await newService.startWorkout(NEW_START)

    // Llega la respuesta vieja y pasa el tiempo suficiente para su volcado de 30 s.
    releaseOldRead?.({
      state: 'connected',
      samples: [{ seq: 99, t: NOW + 2000, bpm: 199 }],
    })
    await vi.advanceTimersByTimeAsync(30_000)

    let stored = decodeLiveHeartRateCapture(
      fakeLocalStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY),
    )
    expect(stored?.startedAt).toBe(NEW_START)
    expect(stored?.buckets).toEqual([{ t: NOW + 60 * 60_000, sum: 150, count: 1, max: 150 }])
    expect(JSON.stringify(stored)).not.toContain('199')

    // El descarte viejo que llega tarde no toca la captura ni el servicio nuevos.
    oldService.discardWorkout(OLD_START)
    await vi.advanceTimersByTimeAsync(30_000)
    stored = decodeLiveHeartRateCapture(
      fakeLocalStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY),
    )
    expect(stored?.startedAt).toBe(NEW_START)
    expect(stored?.buckets.length).toBeGreaterThan(0)
    expect(JSON.stringify(stored)).not.toContain('199')

    await newService.stop()
    oldService.discardWorkout(OLD_START)
    await Promise.resolve()
  })
})

describe('carrera reset de fábrica → volcado tardío', () => {
  it('un flush pendiente del servicio no reescribe la captura después del wipe', async () => {
    const bridge = makeBridge()
    bridge.readLive.mockImplementation(async () => ({
      state: 'connected',
      samples: [{ seq: 1, t: Date.now(), bpm: 130 }],
    }))
    const service = createLiveHeartRateService({
      getBridge: async () => bridge,
      storage: fakeLocalStorage,
    })
    await service.startWorkout(OLD_START)
    expect(fakeLocalStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBeNull()

    const deleteBackups = vi.fn(async () => undefined)
    await performFactoryReset({
      cancelNotifications: async () => undefined,
      resetStores: () => undefined,
      transaction: async (scope) => {
        await scope()
      },
      getTables: () => [],
      deleteBackups,
      clearStorage: () => {
        for (const key of RESET_LOCAL_STORAGE_KEYS) localStorage.removeItem(key)
      },
      reload: () => undefined,
    })
    expect(fakeLocalStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBeNull()

    // Vencen el volcado periódico y el sondeo; también un stop tardío intenta volcar.
    await vi.advanceTimersByTimeAsync(31_000)
    expect(fakeLocalStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBeNull()
    await service.stop()
    expect(fakeLocalStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)).toBeNull()
  })
})
