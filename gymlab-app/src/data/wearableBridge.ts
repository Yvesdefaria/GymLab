// Puente con GymLabHealth (Fase 161): Android lee Health Connect con el plugin propio;
// web e iOS usan un puente nulo (iOS tendrá su lector más adelante). Los métodos son
// envoltorios planos: nunca se devuelve el Proxy de Capacitor desde una función async.
import { registerPlugin } from '@capacitor/core'
import { platformName } from '@/platform'
import type {
  WearableExerciseSession,
  WearableHealthStatus,
  WearableHeartRateSample,
  WearablePermissions,
  WearableRange,
  WearableRestingHeartRateRecord,
  WearableSleepSession,
} from '@/domain/wearables'

export interface WearableHeartRateRead {
  granted: boolean
  samples: WearableHeartRateSample[]
}

export interface WearableSleepRead {
  granted: boolean
  sessions: WearableSleepSession[]
}

export interface WearableRestingHeartRateRead {
  granted: boolean
  records: WearableRestingHeartRateRecord[]
}

export interface WearableExerciseRead {
  granted: boolean
  sessions: WearableExerciseSession[]
}

export interface WearableBridge {
  getStatus(): Promise<WearableHealthStatus>
  requestPermissions(): Promise<WearableHealthStatus>
  readHeartRate(range: WearableRange): Promise<WearableHeartRateRead>
  readSleep(range: WearableRange): Promise<WearableSleepRead>
  readRestingHeartRate(range: WearableRange): Promise<WearableRestingHeartRateRead>
  readExerciseSessions(range: WearableRange): Promise<WearableExerciseRead>
  getSourceLabels(sources: string[]): Promise<Record<string, string>>
  openHealthConnectSettings(): Promise<void>
  showHealthConnectInPlayStore(): Promise<void>
}

interface GymLabHealthWearablePlugin {
  getWearableStatus(): Promise<Partial<WearableHealthStatus> & { granted?: Partial<WearablePermissions> }>
  requestWearablePermissions(): Promise<
    Partial<WearableHealthStatus> & { granted?: Partial<WearablePermissions> }
  >
  readHeartRate(input: WearableRange): Promise<Partial<WearableHeartRateRead>>
  readSleep(input: WearableRange): Promise<Partial<WearableSleepRead>>
  readRestingHeartRate(input: WearableRange): Promise<Partial<WearableRestingHeartRateRead>>
  readExerciseSessions(input: WearableRange): Promise<Partial<WearableExerciseRead>>
  getSourceLabels(input: { sources: string[] }): Promise<{ labels?: Record<string, string> }>
}

const NO_PERMISSIONS: WearablePermissions = {
  heartRate: false,
  sleep: false,
  restingHeartRate: false,
  exercise: false,
  calories: false,
}

const normalizeStatus = (raw: {
  available?: unknown
  granted?: Partial<WearablePermissions>
} | null | undefined): WearableHealthStatus => ({
  available: Boolean(raw?.available),
  granted: {
    heartRate: raw?.granted?.heartRate === true,
    sleep: raw?.granted?.sleep === true,
    restingHeartRate: raw?.granted?.restingHeartRate === true,
    exercise: raw?.granted?.exercise === true,
    calories: raw?.granted?.calories === true,
  },
})

const normalizeLabels = (labels: Record<string, string> | undefined): Record<string, string> => {
  const out: Record<string, string> = {}
  if (!labels || typeof labels !== 'object') return out
  for (const [source, label] of Object.entries(labels)) {
    if (typeof label === 'string' && label !== '') out[source] = label
  }
  return out
}

const createNullBridge = (): WearableBridge => ({
  getStatus: async () => ({ available: false, granted: { ...NO_PERMISSIONS } }),
  requestPermissions: async () => ({ available: false, granted: { ...NO_PERMISSIONS } }),
  readHeartRate: async () => ({ granted: false, samples: [] }),
  readSleep: async () => ({ granted: false, sessions: [] }),
  readRestingHeartRate: async () => ({ granted: false, records: [] }),
  readExerciseSessions: async () => ({ granted: false, sessions: [] }),
  getSourceLabels: async (sources) => Object.fromEntries(sources.map((source) => [source, source])),
  openHealthConnectSettings: async () => undefined,
  showHealthConnectInPlayStore: async () => undefined,
})

const createAndroidBridge = (): WearableBridge => {
  let plugin: GymLabHealthWearablePlugin | undefined
  const getPlugin = (): GymLabHealthWearablePlugin => {
    plugin ??= registerPlugin<GymLabHealthWearablePlugin>('GymLabHealth')
    return plugin
  }
  return {
    getStatus: async () => normalizeStatus(await getPlugin().getWearableStatus()),
    requestPermissions: async () =>
      normalizeStatus(await getPlugin().requestWearablePermissions()),
    readHeartRate: async (range) => {
      const raw = await getPlugin().readHeartRate({ startMs: range.startMs, endMs: range.endMs })
      return {
        granted: raw?.granted === true,
        samples: Array.isArray(raw?.samples) ? raw.samples : [],
      }
    },
    readSleep: async (range) => {
      const raw = await getPlugin().readSleep({ startMs: range.startMs, endMs: range.endMs })
      return {
        granted: raw?.granted === true,
        sessions: Array.isArray(raw?.sessions) ? raw.sessions : [],
      }
    },
    readRestingHeartRate: async (range) => {
      const raw = await getPlugin().readRestingHeartRate({
        startMs: range.startMs,
        endMs: range.endMs,
      })
      return {
        granted: raw?.granted === true,
        records: Array.isArray(raw?.records) ? raw.records : [],
      }
    },
    readExerciseSessions: async (range) => {
      const raw = await getPlugin().readExerciseSessions({
        startMs: range.startMs,
        endMs: range.endMs,
      })
      return {
        granted: raw?.granted === true,
        sessions: Array.isArray(raw?.sessions) ? raw.sessions : [],
      }
    },
    getSourceLabels: async (sources) => {
      const raw = await getPlugin().getSourceLabels({ sources: [...sources] })
      return normalizeLabels(raw?.labels)
    },
    // Abrir ajustes o Play Store es una acción de sistema de capacitor-health
    // (no del plugin propio): se envuelve acá para que la UI no toque plugins.
    openHealthConnectSettings: async () => {
      const { Health } = await import('capacitor-health')
      await Health.openHealthConnectSettings()
    },
    showHealthConnectInPlayStore: async () => {
      const { Health } = await import('capacitor-health')
      await Health.showHealthConnectInPlayStore()
    },
  }
}

// En Android se usa el plugin propio; iOS queda nulo hasta tener lector Swift.
export const getWearableBridge = async (): Promise<WearableBridge> =>
  platformName() === 'android' ? createAndroidBridge() : createNullBridge()
