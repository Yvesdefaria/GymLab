// Propósito: Puente de pulso en vivo: web/iOS usan el puente nulo sin registrar plugin, Android envuelve GymLabHeartRate sin devolver el Proxy y el transporte falso es inyectable para tests.
// Cubre: Fase 161 T8b (S3, S11) · Ejecutar: npx vitest run tests/unit/data/wearables/liveHeartRateBridge.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { platform, plugin, registerPluginSpy } = vi.hoisted(() => {
  const platform = { value: 'android' as 'android' | 'ios' | 'web' }
  const plugin: Record<string, ReturnType<typeof vi.fn>> = {
    getLiveStatus: vi.fn(),
    pairDevice: vi.fn(),
    listConnectedDevices: vi.fn(),
    pairConnected: vi.fn(),
    unpairDevice: vi.fn(),
    startLive: vi.fn(),
    stopLive: vi.fn(),
    readLive: vi.fn(),
  }
  Object.defineProperty(plugin, 'then', {
    get() {
      throw new Error('plugin-thenable-returned')
    },
  })
  const registerPluginSpy = vi.fn(() => plugin)
  return { platform, plugin, registerPluginSpy }
})

vi.mock('@/platform', () => ({ platformName: () => platform.value }))
vi.mock('@capacitor/core', () => ({ registerPlugin: registerPluginSpy }))

const {
  createHeartRateBridge,
  getLiveHeartRateBridge,
  clearLiveHeartRatePairing,
} = await import('@/data/liveHeartRateBridge')

const pairedStatus = {
  supported: true,
  bluetoothOn: true,
  permission: true,
  device: { name: 'HR Watch 4F2A' },
  state: 'idle',
}

beforeEach(() => {
  platform.value = 'android'
  delete (globalThis as { __gymlabHeartRateTransport?: unknown }).__gymlabHeartRateTransport
  for (const spy of Object.values(plugin)) spy.mockReset()
  registerPluginSpy.mockClear()
})

describe('puente nulo web/iOS', () => {
  it.each(['web', 'ios'] as const)('%s no registra plugin y responde honestamente', async (name) => {
    platform.value = name
    const bridge = await getLiveHeartRateBridge()
    expect(registerPluginSpy).not.toHaveBeenCalled()
    expect(await bridge.getLiveStatus()).toEqual({
      supported: false,
      bluetoothOn: false,
      permission: false,
      device: null,
      state: 'idle',
    })
    expect(await bridge.pairDevice({ showAll: false })).toEqual({
      result: 'unsupported',
      device: null,
    })
    expect(await bridge.unpairDevice()).toEqual({ device: null })
    expect(await bridge.startLive()).toEqual({ state: 'idle' })
    expect(await bridge.stopLive()).toEqual({ state: 'idle' })
    expect(await bridge.readLive({ afterSeq: 0 })).toEqual({ state: 'idle', samples: [] })
    expect(await bridge.listConnectedDevices()).toEqual({
      permission: false,
      bluetoothOn: false,
      devices: [],
    })
    expect(await bridge.pairConnected({ ref: 'c1' })).toEqual({ result: 'notFound', device: null })
    await expect(clearLiveHeartRatePairing()).resolves.toBeUndefined()
    expect(plugin.unpairDevice).not.toHaveBeenCalled()
  })
})

describe('puente Android', () => {
  it('envuelve el plugin sin devolver el Proxy y normaliza cada respuesta', async () => {
    plugin.getLiveStatus.mockResolvedValue(pairedStatus)
    plugin.pairDevice.mockResolvedValue({ result: 'paired', device: { name: 'HR' } })
    plugin.listConnectedDevices.mockResolvedValue({
      permission: true,
      bluetoothOn: true,
      devices: [
        { ref: 'c1', name: 'EF18', heartRate: 'yes' },
        { ref: 'c2', name: '', heartRate: 'unknown' },
      ],
    })
    plugin.pairConnected.mockResolvedValue({ result: 'paired', device: { name: '' } })
    plugin.unpairDevice.mockResolvedValue({ device: null })
    plugin.startLive.mockResolvedValue({ state: 'connecting' })
    plugin.stopLive.mockResolvedValue({ state: 'idle' })
    plugin.readLive.mockResolvedValue({
      state: 'connected',
      samples: [
        { seq: 1, t: 1000, bpm: 128 },
        { seq: 2, t: 2000, bpm: 0 },
        { seq: 3, t: 3000, bpm: 300 },
      ],
    })

    const bridge = await getLiveHeartRateBridge()
    expect(bridge).not.toBe(plugin)
    expect(await bridge.getLiveStatus()).toEqual(pairedStatus)
    expect(registerPluginSpy).toHaveBeenCalledWith('GymLabHeartRate')
    expect(await bridge.pairDevice({ showAll: true })).toEqual({
      result: 'paired',
      device: { name: 'HR' },
    })
    expect(await bridge.listConnectedDevices()).toEqual({
      permission: true,
      bluetoothOn: true,
      devices: [
        { ref: 'c1', name: 'EF18', heartRate: 'yes' },
        { ref: 'c2', name: '', heartRate: 'unknown' },
      ],
    })
    expect(await bridge.pairConnected({ ref: 'c1' })).toEqual({
      result: 'paired',
      device: { name: '' },
    })
    expect(await bridge.unpairDevice()).toEqual({ device: null })
    expect(await bridge.startLive()).toEqual({ state: 'connecting' })
    expect(await bridge.stopLive()).toEqual({ state: 'idle' })
    expect(await bridge.readLive({ afterSeq: 7 })).toEqual({
      state: 'connected',
      samples: [{ seq: 1, t: 1000, bpm: 128 }],
    })
    plugin.readLive.mockResolvedValueOnce({ state: 'noHeartRate', samples: [] })
    expect(await bridge.readLive({ afterSeq: 7 })).toEqual({
      state: 'noHeartRate',
      samples: [],
    })

    expect(plugin.pairDevice).toHaveBeenCalledWith({ showAll: true })
    expect(plugin.listConnectedDevices).toHaveBeenCalledWith()
    expect(plugin.pairConnected).toHaveBeenCalledWith({ ref: 'c1' })
    expect(plugin.readLive).toHaveBeenCalledWith({ afterSeq: 7 })
    expect(plugin.getLiveStatus).toHaveBeenCalledWith()
    expect(plugin.unpairDevice).toHaveBeenCalledWith()
    expect(plugin.startLive).toHaveBeenCalledWith()
    expect(plugin.stopLive).toHaveBeenCalledWith()
  })

  it('clearLiveHeartRatePairing desvincula a través del puente', async () => {
    plugin.unpairDevice.mockResolvedValue({ device: null })
    await clearLiveHeartRatePairing()
    expect(plugin.unpairDevice).toHaveBeenCalledTimes(1)
  })

  it('respuestas parciales o inválidas no rompen el contrato', async () => {
    plugin.getLiveStatus.mockResolvedValue({ supported: 1 })
    plugin.pairDevice.mockResolvedValue({})
    plugin.listConnectedDevices.mockRejectedValue(new Error('sin método'))
    plugin.pairConnected.mockResolvedValue({ result: 'raro', device: { name: 'HR' } })
    plugin.startLive.mockResolvedValue({})
    plugin.readLive.mockResolvedValue({ samples: null })
    const bridge = await getLiveHeartRateBridge()
    expect(await bridge.getLiveStatus()).toEqual({
      supported: true,
      bluetoothOn: false,
      permission: false,
      device: null,
      state: 'idle',
    })
    expect(await bridge.pairDevice({ showAll: false })).toEqual({
      result: 'unsupported',
      device: null,
    })
    await expect(bridge.listConnectedDevices()).rejects.toThrow()
    expect(await bridge.pairConnected({ ref: 'c1' })).toEqual({ result: 'notFound', device: null })
    expect(await bridge.startLive()).toEqual({ state: 'idle' })
    expect(await bridge.readLive({ afterSeq: 0 })).toEqual({ state: 'idle', samples: [] })
  })
})

describe('transporte falso inyectable', () => {
  it('permite inyectar un transporte en web sin registrar el plugin', async () => {
    platform.value = 'web'
    const transport = {
      getLiveStatus: vi.fn(async () => pairedStatus),
      pairDevice: vi.fn(async () => ({ result: 'cancelled', device: null })),
      listConnectedDevices: vi.fn(async () => ({
        permission: true,
        bluetoothOn: true,
        devices: [{ ref: 'c1', name: '', heartRate: 'no' }],
      })),
      pairConnected: vi.fn(async () => ({ result: 'paired', device: { name: 'HR' } })),
      unpairDevice: vi.fn(async () => ({ device: null })),
      startLive: vi.fn(async () => ({ state: 'connected' })),
      stopLive: vi.fn(async () => ({ state: 'idle' })),
      readLive: vi.fn(async () => ({
        state: 'connected',
        samples: [{ seq: 4, t: 5000, bpm: 99 }],
      })),
    }
    ;(globalThis as { __gymlabHeartRateTransport?: unknown }).__gymlabHeartRateTransport = transport
    const bridge = await getLiveHeartRateBridge()
    expect(registerPluginSpy).not.toHaveBeenCalled()
    expect(await bridge.getLiveStatus()).toEqual(pairedStatus)
    expect(await bridge.listConnectedDevices()).toEqual({
      permission: true,
      bluetoothOn: true,
      devices: [{ ref: 'c1', name: '', heartRate: 'no' }],
    })
    expect(await bridge.pairConnected({ ref: 'c1' })).toEqual({
      result: 'paired',
      device: { name: 'HR' },
    })
    expect(transport.pairConnected).toHaveBeenCalledWith({ ref: 'c1' })
    expect(await bridge.startLive()).toEqual({ state: 'connected' })
    expect(await bridge.readLive({ afterSeq: 3 })).toEqual({
      state: 'connected',
      samples: [{ seq: 4, t: 5000, bpm: 99 }],
    })
    expect(transport.readLive).toHaveBeenCalledWith({ afterSeq: 3 })
  })

  it('createHeartRateBridge acepta plataforma y transporte explícitos y falla si falta listConnectedDevices', async () => {
    const transport = {
      getLiveStatus: vi.fn(async () => pairedStatus),
      pairDevice: vi.fn(async () => ({ result: 'notFound', device: null })),
      unpairDevice: vi.fn(async () => ({ device: null })),
      startLive: vi.fn(async () => ({ state: 'connecting' })),
      stopLive: vi.fn(async () => ({ state: 'idle' })),
      readLive: vi.fn(async () => ({ state: 'connecting', samples: [] })),
    }
    const bridge = createHeartRateBridge({ platform: 'web', transport })
    expect(await bridge.pairDevice({ showAll: false })).toEqual({
      result: 'notFound',
      device: null,
    })
    expect(transport.pairDevice).toHaveBeenCalledWith({ showAll: false })
    // Plugin viejo sin el método nuevo: el puente lo informa para que la UI caiga al buscador.
    await expect(bridge.listConnectedDevices()).rejects.toThrow()
    await expect(bridge.pairConnected({ ref: 'c1' })).rejects.toThrow()
  })
})
