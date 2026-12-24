// Propósito: Puente wearable sobre GymLabHealth: Android envuelve el plugin (nunca devuelve el Proxy), web/iOS usan el puente nulo con respuestas honestas y etiquetas por defecto.
// Cubre: Fase 161 T4 (S9, contrato nativo) · Ejecutar: npx vitest run tests/unit/data/wearables/wearableBridge.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { platform, plugin, registerPluginSpy } = vi.hoisted(() => {
  const platform = { value: 'android' as 'android' | 'ios' | 'web' }
  const plugin: Record<string, ReturnType<typeof vi.fn>> = {
    getWearableStatus: vi.fn(),
    requestWearablePermissions: vi.fn(),
    readHeartRate: vi.fn(),
    readSleep: vi.fn(),
    readRestingHeartRate: vi.fn(),
    readExerciseSessions: vi.fn(),
    getSourceLabels: vi.fn(),
  }
  // Si un async devolviera el Proxy del plugin, el runtime leería `.then` y explotaría.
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
const healthPlugin = { openHealthConnectSettings: vi.fn(), showHealthConnectInPlayStore: vi.fn() }
vi.mock('capacitor-health', () => ({ Health: healthPlugin }))

const { getWearableBridge } = await import('@/data/wearableBridge')

const grantAll = {
  heartRate: true,
  sleep: true,
  restingHeartRate: true,
  exercise: true,
  calories: true,
}

beforeEach(() => {
  platform.value = 'android'
  for (const spy of Object.values(plugin)) spy.mockReset()
  registerPluginSpy.mockClear()
  healthPlugin.openHealthConnectSettings.mockReset().mockResolvedValue(undefined)
  healthPlugin.showHealthConnectInPlayStore.mockReset().mockResolvedValue(undefined)
})

describe('wearableBridge — puente nulo', () => {
  it.each(['web', 'ios'] as const)('%s no registra el plugin y responde sin disponibilidad', async (name) => {
    platform.value = name
    const bridge = await getWearableBridge()
    expect(registerPluginSpy).not.toHaveBeenCalled()
    expect(await bridge.getStatus()).toEqual({
      available: false,
      granted: {
        heartRate: false,
        sleep: false,
        restingHeartRate: false,
        exercise: false,
        calories: false,
      },
    })
    expect(await bridge.requestPermissions()).toMatchObject({ available: false })
    expect(await bridge.readHeartRate({ startMs: 1, endMs: 2 })).toEqual({
      granted: false,
      samples: [],
    })
    expect(await bridge.readSleep({ startMs: 1, endMs: 2 })).toEqual({
      granted: false,
      sessions: [],
    })
    expect(await bridge.readRestingHeartRate({ startMs: 1, endMs: 2 })).toEqual({
      granted: false,
      records: [],
    })
    expect(await bridge.readExerciseSessions({ startMs: 1, endMs: 2 })).toEqual({
      granted: false,
      sessions: [],
    })
    expect(await bridge.getSourceLabels(['com.a', 'com.b'])).toEqual({
      'com.a': 'com.a',
      'com.b': 'com.b',
    })
    expect(await bridge.openHealthConnectSettings()).toBeUndefined()
    expect(await bridge.showHealthConnectInPlayStore()).toBeUndefined()
    expect(healthPlugin.openHealthConnectSettings).not.toHaveBeenCalled()
    expect(healthPlugin.showHealthConnectInPlayStore).not.toHaveBeenCalled()
  })
})

describe('wearableBridge — Android', () => {
  it('envuelve el plugin sin devolver el Proxy y delega cada método con su payload', async () => {
    plugin.getWearableStatus.mockResolvedValue({ available: true, granted: grantAll })
    plugin.requestWearablePermissions.mockResolvedValue({ available: true, granted: grantAll })
    plugin.readHeartRate.mockResolvedValue({
      granted: true,
      samples: [{ t: 10, bpm: 120, source: 'com.a' }],
    })
    plugin.readSleep.mockResolvedValue({
      granted: true,
      sessions: [
        { id: 's1', startMs: 1, endMs: 2, asleepMinutes: 60, source: 'com.a' },
      ],
    })
    plugin.readRestingHeartRate.mockResolvedValue({
      granted: true,
      records: [{ t: 1, bpm: 55, source: 'com.a' }],
    })
    plugin.readExerciseSessions.mockResolvedValue({
      granted: true,
      sessions: [
        {
          id: 'e1',
          startMs: 1,
          endMs: 2,
          type: 'walking',
          title: null,
          calories: null,
          source: 'com.a',
        },
      ],
    })
    plugin.getSourceLabels.mockResolvedValue({ labels: { 'com.a': 'Reloj A' } })

    const bridge = await getWearableBridge()
    expect(bridge).not.toBe(plugin)

    expect(await bridge.getStatus()).toEqual({ available: true, granted: grantAll })
    expect(registerPluginSpy).toHaveBeenCalledWith('GymLabHealth')
    expect(await bridge.requestPermissions()).toEqual({ available: true, granted: grantAll })
    expect(await bridge.readHeartRate({ startMs: 1000, endMs: 2000 })).toMatchObject({
      granted: true,
    })
    expect(await bridge.readSleep({ startMs: 1000, endMs: 2000 })).toMatchObject({
      granted: true,
    })
    expect(await bridge.readRestingHeartRate({ startMs: 1000, endMs: 2000 })).toMatchObject({
      granted: true,
    })
    expect(await bridge.readExerciseSessions({ startMs: 1000, endMs: 2000 })).toMatchObject({
      granted: true,
    })
    expect(await bridge.getSourceLabels(['com.a'])).toEqual({ 'com.a': 'Reloj A' })

    expect(plugin.getWearableStatus).toHaveBeenCalledWith()
    expect(plugin.requestWearablePermissions).toHaveBeenCalledWith()
    expect(plugin.readHeartRate).toHaveBeenCalledWith({ startMs: 1000, endMs: 2000 })
    expect(plugin.readSleep).toHaveBeenCalledWith({ startMs: 1000, endMs: 2000 })
    expect(plugin.readRestingHeartRate).toHaveBeenCalledWith({ startMs: 1000, endMs: 2000 })
    expect(plugin.readExerciseSessions).toHaveBeenCalledWith({ startMs: 1000, endMs: 2000 })
    expect(plugin.getSourceLabels).toHaveBeenCalledWith({ sources: ['com.a'] })
    expect(await bridge.openHealthConnectSettings()).toBeUndefined()
    expect(await bridge.showHealthConnectInPlayStore()).toBeUndefined()
    expect(healthPlugin.openHealthConnectSettings).toHaveBeenCalledTimes(1)
    expect(healthPlugin.showHealthConnectInPlayStore).toHaveBeenCalledTimes(1)
  })

  it('normaliza respuestas parciales del plugin a booleanos y listas seguras', async () => {
    plugin.getWearableStatus.mockResolvedValue({ available: 1, granted: { sleep: true } })
    plugin.readHeartRate.mockResolvedValue({ granted: true })
    plugin.readSleep.mockResolvedValue({ granted: true, sessions: null })
    plugin.readRestingHeartRate.mockResolvedValue({ granted: true, records: undefined })
    plugin.readExerciseSessions.mockResolvedValue({ granted: true })
    plugin.getSourceLabels.mockResolvedValue({})

    const bridge = await getWearableBridge()
    expect(await bridge.getStatus()).toEqual({
      available: true,
      granted: {
        heartRate: false,
        sleep: true,
        restingHeartRate: false,
        exercise: false,
        calories: false,
      },
    })
    expect(await bridge.readHeartRate({ startMs: 1, endMs: 2 })).toEqual({
      granted: true,
      samples: [],
    })
    expect(await bridge.readSleep({ startMs: 1, endMs: 2 })).toEqual({
      granted: true,
      sessions: [],
    })
    expect(await bridge.readRestingHeartRate({ startMs: 1, endMs: 2 })).toEqual({
      granted: true,
      records: [],
    })
    expect(await bridge.readExerciseSessions({ startMs: 1, endMs: 2 })).toEqual({
      granted: true,
      sessions: [],
    })
    expect(await bridge.getSourceLabels(['com.a'])).toEqual({})
  })
})
