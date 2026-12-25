// F161 T8b: puente con GymLabHeartRate. Android envuelve el plugin propio; web
// e iOS usan un puente nulo honesto. Igual que wearableBridge, los métodos son
// funciones async planas que nunca devuelven el Proxy de Capacitor. En dev/test
// se puede inyectar un transporte falso por globalThis para e2e y tests.
import { registerPlugin } from '@capacitor/core'
import { platformName, type PlatformName } from '@/platform'
import {
  normalizeLiveSamples,
  normalizeLiveState,
  normalizeLiveStatus,
  normalizePairResult,
  type LiveHeartRatePairResult,
  type LiveHeartRateSample,
  type LiveHeartRateStatus,
} from '@/domain/liveHeartRate'

export interface HeartRateBridge {
  getLiveStatus(): Promise<LiveHeartRateStatus>
  pairDevice(input: { showAll: boolean }): Promise<LiveHeartRatePairResult>
  unpairDevice(): Promise<{ device: { name: string } | null }>
  startLive(): Promise<{ state: LiveHeartRateStatus['state'] }>
  stopLive(): Promise<{ state: LiveHeartRateStatus['state'] }>
  readLive(input: { afterSeq: number }): Promise<{
    state: LiveHeartRateStatus['state']
    samples: LiveHeartRateSample[]
  }>
}

// Forma cruda del plugin local (sin normalizar) para inyectar un transporte falso.
export interface HeartRatePluginTransport {
  getLiveStatus(): Promise<unknown>
  pairDevice(input: { showAll: boolean }): Promise<unknown>
  unpairDevice(): Promise<unknown>
  startLive(): Promise<unknown>
  stopLive(): Promise<unknown>
  readLive(input: { afterSeq: number }): Promise<unknown>
}

const INJECTED_TRANSPORT_KEY = '__gymlabHeartRateTransport'

const injectedTransport = (): HeartRatePluginTransport | null => {
  if (!(import.meta.env.DEV || import.meta.env.MODE === 'test')) return null
  const candidate = (globalThis as Record<string, unknown>)[INJECTED_TRANSPORT_KEY]
  return candidate && typeof candidate === 'object'
    ? (candidate as HeartRatePluginTransport)
    : null
}

const normalizeDevice = (raw: unknown): { name: string } | null => {
  if (!raw || typeof raw !== 'object') return null
  const name = (raw as { name?: unknown }).name
  return typeof name === 'string' && name.trim() !== '' ? { name } : null
}

const createNullBridge = (): HeartRateBridge => ({
  getLiveStatus: async () => ({
    supported: false,
    bluetoothOn: false,
    permission: false,
    device: null,
    state: 'idle',
  }),
  pairDevice: async () => ({ result: 'unsupported', device: null }),
  unpairDevice: async () => ({ device: null }),
  startLive: async () => ({ state: 'idle' }),
  stopLive: async () => ({ state: 'idle' }),
  readLive: async () => ({ state: 'idle', samples: [] }),
})

const createTransportBridge = (transport: HeartRatePluginTransport): HeartRateBridge => ({
  getLiveStatus: async () => normalizeLiveStatus(await transport.getLiveStatus()),
  pairDevice: async (input) => normalizePairResult(await transport.pairDevice(input)),
  unpairDevice: async () => {
    const raw = (await transport.unpairDevice()) as { device?: unknown } | null
    return { device: normalizeDevice(raw?.device) }
  },
  startLive: async () => {
    const raw = (await transport.startLive()) as { state?: unknown } | null
    return { state: normalizeLiveState(raw?.state) }
  },
  stopLive: async () => {
    const raw = (await transport.stopLive()) as { state?: unknown } | null
    return { state: normalizeLiveState(raw?.state) }
  },
  readLive: async (input) => {
    const raw = (await transport.readLive(input)) as {
      state?: unknown
      samples?: unknown
    } | null
    return {
      state: normalizeLiveState(raw?.state),
      samples: normalizeLiveSamples(raw?.samples),
    }
  },
})

const createAndroidBridge = (): HeartRateBridge => {
  let plugin: HeartRatePluginTransport | undefined
  const getPlugin = (): HeartRatePluginTransport => {
    plugin ??= registerPlugin<HeartRatePluginTransport>('GymLabHeartRate')
    return plugin
  }
  return {
    getLiveStatus: async () => normalizeLiveStatus(await getPlugin().getLiveStatus()),
    pairDevice: async (input) => normalizePairResult(await getPlugin().pairDevice(input)),
    unpairDevice: async () => {
      const raw = (await getPlugin().unpairDevice()) as { device?: unknown } | null
      return { device: normalizeDevice(raw?.device) }
    },
    startLive: async () => {
      const raw = (await getPlugin().startLive()) as { state?: unknown } | null
      return { state: normalizeLiveState(raw?.state) }
    },
    stopLive: async () => {
      const raw = (await getPlugin().stopLive()) as { state?: unknown } | null
      return { state: normalizeLiveState(raw?.state) }
    },
    readLive: async (input) => {
      const raw = (await getPlugin().readLive(input)) as {
        state?: unknown
        samples?: unknown
      } | null
      return {
        state: normalizeLiveState(raw?.state),
        samples: normalizeLiveSamples(raw?.samples),
      }
    },
  }
}

export const createHeartRateBridge = (options: {
  platform?: PlatformName
  transport?: HeartRatePluginTransport
} = {}): HeartRateBridge => {
  if (options.transport) return createTransportBridge(options.transport)
  const platform = options.platform ?? platformName()
  return platform === 'android' ? createAndroidBridge() : createNullBridge()
}

export const getLiveHeartRateBridge = async (): Promise<HeartRateBridge> => {
  const transport = injectedTransport()
  if (transport) return createTransportBridge(transport)
  return createHeartRateBridge()
}

// Best-effort para el reset de fábrica: olvida el dispositivo vinculado sin
// lanzar si el puente no existe o falla (el llamador igual atrapa).
export const clearLiveHeartRatePairing = async (): Promise<void> => {
  const bridge = await getLiveHeartRateBridge()
  await bridge.unpairDevice()
}
