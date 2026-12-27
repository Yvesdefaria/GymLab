// Propósito: Servicio de pulso en vivo: sondeo ~1 Hz solo mientras está iniciado, un solo vuelo, obsoleto a los 10 s, parada y limpieza de timers, sin efecto sin dispositivo, reconexión, vinculación y captura acotada con volcado cada 30 s tolerante a fallos.
// Cubre: Fase 161 T8b (S10, S11) · Ejecutar: npx vitest run tests/unit/data/wearables/liveHeartRateService.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLiveHeartRateService } from '@/data/liveHeartRateService'
import { decodeLiveHeartRateCapture } from '@/data/liveHeartRateCapture'
import type { LiveHeartRateCaptureStorage } from '@/data/liveHeartRateCapture'
import type { HeartRateBridge } from '@/data/liveHeartRateBridge'
import { LIVE_HEART_RATE_CAPTURE_STORAGE_KEY } from '@/lib/liveHeartRateCaptureStorage'
import { LIVE_CONNECTED_LIST_TIMEOUT_MS, type LiveHeartRateSample, type LiveHeartRateStatus } from '@/domain/liveHeartRate'

const NOW = Date.parse('2026-12-24T10:00:00.000Z')
const START_ISO = new Date(NOW).toISOString()

const PAIRED: LiveHeartRateStatus = {
  supported: true,
  bluetoothOn: true,
  permission: true,
  device: { name: 'HR Watch 4F2A' },
  state: 'idle',
}

const memoryStorage = () => {
  const map = new Map<string, string>()
  const storage: LiveHeartRateCaptureStorage & { map: Map<string, string> } = {
    map,
    getItem: vi.fn((key: string) => map.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void map.set(key, value)),
    removeItem: vi.fn((key: string) => void map.delete(key)),
  }
  return storage
}

const makeBridge = (status: LiveHeartRateStatus = PAIRED) => ({
  getLiveStatus: vi.fn<HeartRateBridge['getLiveStatus']>(async () => status),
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
  startLive: vi.fn<HeartRateBridge['startLive']>(async () => ({ state: 'connecting' })),
  stopLive: vi.fn<HeartRateBridge['stopLive']>(async () => ({ state: 'idle' })),
  readLive: vi.fn<HeartRateBridge['readLive']>(async () => ({
    state: 'connected',
    samples: [],
  })),
})

const setup = (over: { status?: LiveHeartRateStatus; storage?: ReturnType<typeof memoryStorage> } = {}) => {
  const bridge = makeBridge(over.status ?? PAIRED)
  const storage = over.storage ?? memoryStorage()
  const service = createLiveHeartRateService({
    getBridge: async () => bridge,
    storage,
  })
  return { bridge, storage, service }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('sin dispositivo vinculado no hay efecto', () => {
  it('no inicia live, no sondea, no deja timers ni toca la captura', async () => {
    const h = setup({
      status: { supported: true, bluetoothOn: true, permission: true, device: null, state: 'idle' },
    })
    await h.service.startWorkout(START_ISO)
    expect(h.bridge.getLiveStatus).toHaveBeenCalledTimes(1)
    expect(h.bridge.startLive).not.toHaveBeenCalled()
    expect(h.bridge.readLive).not.toHaveBeenCalled()
    expect(h.bridge.stopLive).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    expect(h.storage.setItem).not.toHaveBeenCalled()
    expect(h.service.getSnapshot().device).toBeNull()
    expect(h.service.getSnapshot().active).toBe(true)
  })
})

describe('sondeo y señal', () => {
  it('consulta readLive a ~1 Hz solo mientras está iniciado y entrega el último valor', async () => {
    const h = setup()
    h.bridge.readLive
      .mockResolvedValueOnce({
        state: 'connected',
        samples: [{ seq: 1, t: NOW, bpm: 128 }],
      })
      .mockResolvedValue({ state: 'connected', samples: [] })

    await h.service.startWorkout(START_ISO)
    expect(h.bridge.startLive).toHaveBeenCalledTimes(1)
    expect(h.bridge.readLive).toHaveBeenCalledWith({ afterSeq: 0 })
    expect(h.service.getSnapshot()).toMatchObject({
      statusKnown: true,
      device: { name: 'HR Watch 4F2A' },
      state: 'connected',
      active: true,
      bpm: 128,
    })

    await vi.advanceTimersByTimeAsync(1000)
    expect(h.bridge.readLive).toHaveBeenLastCalledWith({ afterSeq: 1 })
    expect(h.bridge.readLive).toHaveBeenCalledTimes(2)
  })

  it('a los 10 s sin muestras deja de mostrar el número viejo y queda en sin señal', async () => {
    const h = setup()
    h.bridge.readLive
      .mockResolvedValueOnce({
        state: 'connected',
        samples: [{ seq: 1, t: NOW, bpm: 128 }],
      })
      .mockResolvedValue({ state: 'connected', samples: [] })

    await h.service.startWorkout(START_ISO)
    expect(h.service.getSnapshot().bpm).toBe(128)
    await vi.advanceTimersByTimeAsync(9_000)
    expect(h.service.getSnapshot().bpm).toBe(128)
    expect(h.service.getSnapshot().stale).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(h.service.getSnapshot().bpm).toBeNull()
    expect(h.service.getSnapshot().stale).toBe(true)
    expect(h.service.getSnapshot().lastSampleAt).toBe(NOW)
  })

  it('un solo vuelo: si readLive sigue pendiente, los ticks siguientes no lo llaman de nuevo', async () => {
    const h = setup()
    let resolveRead: ((value: { state: 'connected'; samples: LiveHeartRateSample[] }) => void) | undefined
    h.bridge.readLive.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve
        }),
    )
    const pending = h.service.startWorkout(START_ISO)
    await vi.advanceTimersByTimeAsync(0)
    expect(h.bridge.readLive).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.bridge.readLive).toHaveBeenCalledTimes(1)
    resolveRead?.({ state: 'connected', samples: [] })
    await pending
    expect(h.bridge.readLive).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(h.bridge.readLive).toHaveBeenCalledTimes(2)
  })

  it('stop detiene el sondeo, llama a stopLive y no deja timers', async () => {
    const h = setup()
    await h.service.startWorkout(START_ISO)
    const callsBefore = vi.mocked(h.bridge.readLive).mock.calls.length
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    await h.service.stop()
    expect(h.bridge.stopLive).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
    expect(h.service.getSnapshot()).toMatchObject({ active: false, bpm: null })
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.bridge.readLive).toHaveBeenCalledTimes(callsBefore)
  })

  it('reconnect reinicia una conexión perdida y vuelve a mostrar el pulso', async () => {
    const h = setup()
    let reads = 0
    h.bridge.readLive.mockImplementation(async () => {
      reads += 1
      if (reads === 1) return { state: 'connected', samples: [{ seq: 1, t: NOW, bpm: 120 }] }
      if (reads === 2) return { state: 'lost', samples: [] }
      return { state: 'connected', samples: [{ seq: 2, t: Date.now(), bpm: 142 }] }
    })
    await h.service.startWorkout(START_ISO)
    await vi.advanceTimersByTimeAsync(1000)
    expect(h.service.getSnapshot()).toMatchObject({ state: 'lost', bpm: null })

    await h.service.reconnect()
    expect(h.bridge.stopLive).toHaveBeenCalled()
    expect(h.bridge.startLive).toHaveBeenCalledTimes(2)
    expect(h.service.getSnapshot()).toMatchObject({ state: 'connected', bpm: 142 })
  })

  it('startTest usa el mismo sondeo sin capturar para el entreno', async () => {
    const h = setup()
    await h.service.startTest()
    expect(h.bridge.startLive).toHaveBeenCalledTimes(1)
    expect(h.bridge.readLive).toHaveBeenCalled()
    await h.service.stop()
    expect(h.storage.setItem).not.toHaveBeenCalled()
  })

  it('un dispositivo sin 0x180D queda en noHeartRate sin reconectar en bucle', async () => {
    const h = setup()
    h.bridge.startLive.mockResolvedValue({ state: 'connecting' })
    h.bridge.readLive.mockResolvedValue({ state: 'noHeartRate', samples: [] })
    await h.service.startWorkout(START_ISO)
    expect(h.service.getSnapshot()).toMatchObject({
      state: 'noHeartRate',
      bpm: null,
      active: true,
    })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(h.bridge.startLive).toHaveBeenCalledTimes(1)
    expect(h.service.getSnapshot()).toMatchObject({ state: 'noHeartRate', bpm: null })
    expect(h.bridge.readLive.mock.calls.length).toBeGreaterThan(1)
    await h.service.stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('si el reloj retrocede, el último valor sale de la muestra de mayor seq y no de la hora mayor', async () => {
    const h = setup()
    h.bridge.readLive
      .mockResolvedValueOnce({
        state: 'connected',
        samples: [{ seq: 1, t: NOW + 30 * 60_000, bpm: 120 }],
      })
      .mockResolvedValueOnce({
        state: 'connected',
        samples: [{ seq: 2, t: NOW + 20 * 60_000, bpm: 130 }],
      })
      .mockResolvedValue({ state: 'connected', samples: [] })
    await h.service.startWorkout(START_ISO)
    expect(h.service.getSnapshot()).toMatchObject({ bpm: 120, lastSampleAt: NOW + 30 * 60_000 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(h.service.getSnapshot()).toMatchObject({ bpm: 130, lastSampleAt: NOW + 20 * 60_000 })
  })
})

describe('vinculación', () => {
  it('pairDevice delega con showAll, refresca el estado y unpair lo olvida', async () => {
    const h = setup({
      status: { supported: true, bluetoothOn: true, permission: true, device: null, state: 'idle' },
    })
    h.bridge.pairDevice.mockResolvedValueOnce({ result: 'cancelled', device: null })
    expect(await h.service.pairDevice(false)).toEqual({ result: 'cancelled', device: null })
    expect(h.bridge.pairDevice).toHaveBeenCalledWith({ showAll: false })

    h.bridge.pairDevice.mockResolvedValueOnce({ result: 'paired', device: { name: 'HR' } })
    vi.mocked(h.bridge.getLiveStatus).mockResolvedValueOnce({
      ...PAIRED,
      device: { name: 'HR' },
    })
    expect(await h.service.pairDevice(true)).toEqual({ result: 'paired', device: { name: 'HR' } })
    expect(h.bridge.pairDevice).toHaveBeenLastCalledWith({ showAll: true })
    expect(h.service.getSnapshot().device).toEqual({ name: 'HR' })

    h.bridge.unpairDevice.mockResolvedValue({ device: null })
    await h.service.unpairDevice()
    expect(h.bridge.unpairDevice).toHaveBeenCalledTimes(1)
    expect(h.service.getSnapshot()).toMatchObject({ device: null, state: 'idle', active: false })
  })
})

describe('ya conectados primero', () => {
  it('lista dispositivos conectados sin perturbar una sesión en vivo activa', async () => {
    const h = setup()
    h.bridge.readLive.mockResolvedValueOnce({
      state: 'connected',
      samples: [{ seq: 1, t: NOW, bpm: 128 }],
    })
    await h.service.startWorkout(START_ISO)
    const before = h.service.getSnapshot()
    h.bridge.listConnectedDevices.mockResolvedValueOnce({
      permission: true,
      bluetoothOn: true,
      devices: [{ ref: 'c1', name: 'EF18', heartRate: 'yes' }],
    })
    expect(await h.service.listConnectedDevices()).toEqual({
      permission: true,
      bluetoothOn: true,
      devices: [{ ref: 'c1', name: 'EF18', heartRate: 'yes' }],
    })
    expect(h.service.getSnapshot()).toEqual(before)
    expect(h.bridge.stopLive).not.toHaveBeenCalled()
    expect(h.bridge.startLive).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(1000)
    expect(h.bridge.readLive).toHaveBeenCalledTimes(2)
    await h.service.stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('si falla, falta el método o se agota el tiempo devuelve null sin dejar timers', async () => {
    const h = setup()
    h.bridge.listConnectedDevices.mockRejectedValueOnce(new Error('falló'))
    expect(await h.service.listConnectedDevices()).toBeNull()

    ;(h.bridge as { listConnectedDevices?: unknown }).listConnectedDevices = undefined
    expect(await h.service.listConnectedDevices()).toBeNull()

    const h2 = setup()
    let settled = false
    h2.bridge.listConnectedDevices.mockImplementationOnce(() => new Promise(() => undefined))
    const pending = h2.service.listConnectedDevices().then((value) => {
      settled = true
      return value
    })
    await vi.advanceTimersByTimeAsync(LIVE_CONNECTED_LIST_TIMEOUT_MS - 1)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toBeNull()
    expect(settled).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('pairConnected empareja usando el ref, refresca el estado y acepta un dispositivo sin nombre', async () => {
    const h = setup({
      status: { supported: true, bluetoothOn: true, permission: true, device: null, state: 'idle' },
    })
    h.bridge.pairConnected.mockResolvedValueOnce({
      result: 'paired',
      device: { name: '' },
    })
    h.bridge.getLiveStatus.mockResolvedValueOnce({ ...PAIRED, device: { name: '' } })
    expect(await h.service.pairConnected('c2')).toEqual({
      result: 'paired',
      device: { name: '' },
    })
    expect(h.bridge.pairConnected).toHaveBeenCalledWith({ ref: 'c2' })
    expect(h.service.getSnapshot().device).toEqual({ name: '' })
    expect(h.service.getSnapshot().statusKnown).toBe(true)

    h.bridge.pairConnected.mockResolvedValueOnce({ result: 'notFound', device: null })
    expect(await h.service.pairConnected('viejo')).toEqual({
      result: 'notFound',
      device: null,
    })
  })
})

describe('captura para el entreno', () => {
  it('vuelca la captura cada 30 s con formato compacto y la conserva al reanudar la misma sesión', async () => {
    const h = setup()
    h.bridge.readLive
      .mockResolvedValueOnce({
        state: 'connected',
        samples: [{ seq: 1, t: NOW + 1000, bpm: 130 }],
      })
      .mockResolvedValue({ state: 'connected', samples: [] })
    await h.service.startWorkout(START_ISO)
    expect(h.storage.setItem).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(29_000)
    expect(h.storage.setItem).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(h.storage.setItem).toHaveBeenCalledTimes(1)
    const raw = h.storage.map.get(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)
    expect(raw).toBeTruthy()
    const stored = decodeLiveHeartRateCapture(raw ?? null)
    expect(stored).toEqual({
      startedAt: START_ISO,
      buckets: [{ t: NOW, sum: 130, count: 1, max: 130 }],
      lastT: NOW + 1000,
      lastSeq: 1,
      lastRawT: NOW + 1000,
      maxRawT: NOW + 1000,
    })
    await h.service.stop()

    // Reabrir la app con la misma sesión: recupera lo guardado y suma lo nuevo sin duplicar.
    const second = setup({ storage: h.storage })
    second.bridge.readLive
      .mockResolvedValueOnce({
        state: 'connected',
        samples: [
          { seq: 1, t: NOW + 1000, bpm: 130 },
          { seq: 2, t: NOW + 12_000, bpm: 150 },
        ],
      })
      .mockResolvedValue({ state: 'connected', samples: [] })
    await second.service.startWorkout(START_ISO)
    const captured = second.service.finishWorkout()
    expect(captured?.startedAt).toBe(START_ISO)
    expect(captured?.buckets).toEqual([
      { t: NOW, sum: 130, count: 1, max: 130 },
      { t: NOW + 10_000, sum: 150, count: 1, max: 150 },
    ])
  })

  it('nunca mezcla muestras de otra sesión: la captura vieja no pasa a un entreno nuevo', async () => {
    const storage = memoryStorage()
    const oldStart = START_ISO
    const newStart = new Date(NOW + 60 * 60_000).toISOString()
    const first = setup({ storage })
    first.bridge.readLive.mockResolvedValueOnce({
      state: 'connected',
      samples: [{ seq: 1, t: NOW + 1000, bpm: 130 }],
    })
    first.bridge.readLive.mockResolvedValue({ state: 'connected', samples: [] })
    await first.service.startWorkout(oldStart)
    await vi.advanceTimersByTimeAsync(30_000)
    await first.service.stop()

    vi.setSystemTime(NOW + 60 * 60_000)
    const second = setup({ storage })
    second.bridge.readLive.mockResolvedValueOnce({
      state: 'connected',
      samples: [{ seq: 2, t: NOW + 60 * 60_000 + 2000, bpm: 111 }],
    })
    second.bridge.readLive.mockResolvedValue({ state: 'connected', samples: [] })
    await second.service.startWorkout(newStart)
    const captured = second.service.finishWorkout()
    expect(captured?.startedAt).toBe(newStart)
    expect(captured?.buckets).toEqual([
      { t: NOW + 60 * 60_000, sum: 111, count: 1, max: 111 },
    ])
  })

  it('un fallo de storage es inofensivo y fin de sesión limpia timers y captura', async () => {
    const broken: LiveHeartRateCaptureStorage = {
      getItem: vi.fn(() => {
        throw new Error('bloqueado')
      }),
      setItem: vi.fn(() => {
        throw new Error('cuota')
      }),
      removeItem: vi.fn(() => {
        throw new Error('bloqueado')
      }),
    }
    const h = setup({ storage: broken as ReturnType<typeof memoryStorage> })
    h.bridge.readLive.mockResolvedValueOnce({
      state: 'connected',
      samples: [{ seq: 1, t: NOW + 1000, bpm: 121 }],
    })
    h.bridge.readLive.mockResolvedValue({ state: 'connected', samples: [] })
    await h.service.startWorkout(START_ISO)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(h.service.getSnapshot().stale).toBe(true)
    const capture = h.service.finishWorkout()
    expect(capture?.buckets).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
    expect(h.service.getSnapshot().active).toBe(false)
  })

  it('discardWorkout limpia la captura en memoria y en storage', async () => {
    const h = setup()
    h.bridge.readLive.mockResolvedValueOnce({
      state: 'connected',
      samples: [{ seq: 1, t: NOW + 1000, bpm: 121 }],
    })
    h.bridge.readLive.mockResolvedValue({ state: 'connected', samples: [] })
    await h.service.startWorkout(START_ISO)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(h.storage.map.size).toBe(1)
    h.service.discardWorkout()
    expect(h.storage.map.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(h.service.finishWorkout()).toBeNull()
  })
})
