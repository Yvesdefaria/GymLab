// Propósito: fija el contrato web↔nativo de los 4 plugins locales: nombres de registerPlugin, métodos invocados por los puentes, payloads y campos del snapshot.
// Cubre: Fase 160 T7 (S6)
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toLocalDateStr } from '@/domain/dates'

interface FieldSchema {
  type: 'string' | 'number' | 'boolean' | 'array'
  format?: string
  unit?: string
  items?: string
  required?: boolean
  values?: string[]
}

interface MethodSchema {
  request: Record<string, FieldSchema>
  response: Record<string, FieldSchema>
}

interface PluginSchema {
  capacitorName: string
  androidClass: string
  methods: Record<string, MethodSchema>
}

interface PluginsContract {
  version: number
  plugins: Record<string, PluginSchema>
}

interface SnapshotContract {
  version: number
  plugin: string
  method: string
  fields: Record<string, FieldSchema>
}

const contractsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../contracts/native')
const readContract = <T>(name: string): T =>
  JSON.parse(readFileSync(join(contractsDir, name), 'utf8')) as T

const pluginsContract = readContract<PluginsContract>('plugins.json')
const snapshotContract = readContract<SnapshotContract>('widget-snapshot.json')

type PluginCallRecord = { plugin: string; method: string; args: unknown[] }

const { calls, registerPluginSpy, platform } = vi.hoisted(() => {
  const calls: PluginCallRecord[] = []
  const platform = { value: 'android' }
  const responses: Record<string, unknown> = {
    getPermissionState: { state: 'granted' },
    getManufacturer: { manufacturer: 'Acme' },
    openBatterySettings: { opened: true },
    isIgnoringBatteryOptimizations: { ignoring: true },
    getBackgroundReadStatus: { granted: true, available: true },
    requestBackgroundRead: { granted: true, available: true },
    readStepsByHour: { available: true, hours: Array.from({ length: 24 }, () => 0) },
  }
  const makePlugin = (name: string) =>
    new Proxy(
      {},
      {
        get(_target, prop) {
          if (typeof prop !== 'string') return undefined
          return (...args: unknown[]) => {
            calls.push({ plugin: name, method: prop, args })
            if (prop === 'getStatus') {
              return Promise.resolve({
                enabled: true,
                permission: true,
                sensor: true,
                running: true,
              })
            }
            return Promise.resolve(responses[prop] ?? {})
          }
        },
      },
    )
  const registerPluginSpy = vi.fn((name: string) => makePlugin(name))
  return { calls, registerPluginSpy, platform }
})

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => platform.value,
    isNativePlatform: () => platform.value !== 'web',
  },
  registerPlugin: registerPluginSpy,
}))

vi.mock('capacitor-health', () => ({
  Health: {
    isHealthAvailable: vi.fn(async () => ({ available: true })),
    checkHealthPermissions: vi.fn(async () => ({ permissions: { READ_STEPS: true } })),
    requestHealthPermissions: vi.fn(async () => ({ permissions: { READ_STEPS: true } })),
    queryAggregated: vi.fn(async () => ({ aggregatedData: [] })),
  },
}))

const resetBoundary = (): void => {
  platform.value = 'android'
  calls.length = 0
  registerPluginSpy.mockClear()
  vi.resetModules()
}

const assertFieldType = (value: unknown, schema: FieldSchema): void => {
  if (schema.type === 'array') {
    expect(Array.isArray(value)).toBe(true)
    if (schema.items === 'number') {
      expect((value as unknown[]).every((item) => typeof item === 'number')).toBe(true)
    }
    return
  }
  expect(typeof value).toBe(schema.type)
}

const assertPluginCallsMatchContract = (pluginName: string): void => {
  const expectedMethods = Object.keys(pluginsContract.plugins[pluginName].methods)
  const pluginCalls = calls.filter((call) => call.plugin === pluginName)
  expect(pluginCalls.map((call) => call.method).sort()).toEqual([...expectedMethods].sort())

  for (const call of pluginCalls) {
    const methodSchema = pluginsContract.plugins[pluginName].methods[call.method]
    expect(methodSchema).toBeDefined()
    const requestFields = Object.keys(methodSchema.request)
    if (requestFields.length === 0) {
      expect(call.args).toHaveLength(0)
      continue
    }
    expect(call.args).toHaveLength(1)
    const payload = call.args[0] as Record<string, unknown>
    expect(Object.keys(payload).sort()).toEqual([...requestFields].sort())
    for (const [field, schema] of Object.entries(methodSchema.request)) {
      assertFieldType(payload[field], schema)
    }
  }
}

describe('contrato de plugins locales', () => {
  beforeEach(() => {
    resetBoundary()
  })

  it('el contrato está versionado y enumera los cinco plugins existentes', () => {
    expect(pluginsContract.version).toBe(1)
    expect(Object.keys(pluginsContract.plugins).sort()).toEqual([
      'GymLabHealth',
      'GymLabHeartRate',
      'GymLabLiveSteps',
      'GymLabSettings',
      'GymLabWidget',
    ])
  })

  it('cada puente registra el nombre exacto del contrato (incluye Settings y Health)', async () => {
    const widget = await import('@/data/widgetBridge')
    await widget.pushWidgetSnapshot(widget.buildWidgetSnapshot(1, 8_000, '2026-12-19', 70))

    const settings = await import('@/data/appSettings')
    await settings.openNotificationSettings()

    const liveSteps = await import('@/data/liveStepsBridge')
    await liveSteps.getLiveStepsStatus()

    const healthBackground = await import('@/data/healthBackgroundBridge')
    await healthBackground.getHealthBackgroundStatus()

    const health = await import('@/data/healthBridge')
    const bridge = await health.getHealthBridge()
    await bridge.fetchStepsByHour(toLocalDateStr())

    const heartRate = await import('@/data/liveHeartRateBridge')
    const heartRateBridge = await heartRate.getLiveHeartRateBridge()
    await heartRateBridge.getLiveStatus()

    expect(registerPluginSpy).toHaveBeenCalledWith('GymLabWidget')
    expect(registerPluginSpy).toHaveBeenCalledWith('GymLabLiveSteps')
    expect(registerPluginSpy).toHaveBeenCalledWith('GymLabSettings')
    expect(registerPluginSpy).toHaveBeenCalledWith('GymLabHealth')
    expect(registerPluginSpy).toHaveBeenCalledWith('GymLabHeartRate')
    const registeredNames = registerPluginSpy.mock.calls.map(([name]) => name)
    expect(new Set(registeredNames)).toEqual(new Set(Object.keys(pluginsContract.plugins)))
  })

  it('GymLabWidget.update llamó con los campos y tipos del snapshot', async () => {
    const widget = await import('@/data/widgetBridge')
    const snapshot = widget.buildWidgetSnapshot(4_321.4, 7_000, '2026-12-19', 72.5)
    await widget.pushWidgetSnapshot(snapshot)

    assertPluginCallsMatchContract('GymLabWidget')
    const updateCall = calls.find((call) => call.plugin === 'GymLabWidget' && call.method === 'update')
    expect(updateCall?.args[0]).toEqual(snapshot)
    expect(Object.keys(snapshot).sort()).toEqual(Object.keys(snapshotContract.fields).sort())
    expect(Object.keys(pluginsContract.plugins.GymLabWidget.methods.update.request).sort()).toEqual(
      Object.keys(snapshotContract.fields).sort(),
    )
  })

  it('GymLabLiveSteps invoca todos los métodos del contrato con el payload de idioma', async () => {
    const liveSteps = await import('@/data/liveStepsBridge')
    await liveSteps.getLiveStepsStatus()
    await liveSteps.getLiveStepsPermissionState()
    await liveSteps.requestLiveStepsPermission()
    await liveSteps.enableLiveSteps()
    await liveSteps.disableLiveSteps()
    await liveSteps.clearLiveStepsData()
    await liveSteps.setLiveStepsLanguage('en')

    assertPluginCallsMatchContract('GymLabLiveSteps')
    const languageCall = calls.find((call) => call.method === 'setLanguage')
    expect(languageCall?.args[0]).toEqual({ lang: 'en' })
  })

  it('GymLabSettings invoca todos los métodos del contrato y el flag de consentimiento', async () => {
    const settings = await import('@/data/appSettings')
    await settings.openNotificationSettings()
    await settings.syncNativeTelemetryConsent(true)
    await settings.getDeviceManufacturer()
    await settings.openAppDetailsSettings()
    await settings.getBatteryExemption()

    assertPluginCallsMatchContract('GymLabSettings')
    const consentCall = calls.find((call) => call.method === 'setTelemetryConsent')
    expect(consentCall?.args[0]).toEqual({ enabled: true })
  })

  it('GymLabHealth invoca los métodos de background y de pasos por hora', async () => {
    const healthBackground = await import('@/data/healthBackgroundBridge')
    await healthBackground.getHealthBackgroundStatus()
    await healthBackground.requestHealthBackgroundRead()

    const health = await import('@/data/healthBridge')
    const bridge = await health.getHealthBridge()
    await bridge.fetchStepsByHour(toLocalDateStr())

    const wearables = await import('@/data/wearableBridge')
    const wearableBridge = await wearables.getWearableBridge()
    await wearableBridge.getStatus()
    await wearableBridge.requestPermissions()
    await wearableBridge.readHeartRate({ startMs: 1, endMs: 2 })
    await wearableBridge.readSleep({ startMs: 1, endMs: 2 })
    await wearableBridge.readRestingHeartRate({ startMs: 1, endMs: 2 })
    await wearableBridge.readExerciseSessions({ startMs: 1, endMs: 2 })
    await wearableBridge.getSourceLabels(['com.test'])

    assertPluginCallsMatchContract('GymLabHealth')
  })

  it('GymLabHeartRate invoca todos los métodos del contrato de pulso en vivo', async () => {
    const heartRate = await import('@/data/liveHeartRateBridge')
    const bridge = await heartRate.getLiveHeartRateBridge()
    await bridge.getLiveStatus()
    await bridge.pairDevice({ showAll: false })
    await bridge.listConnectedDevices()
    await bridge.pairConnected({ ref: 'c1' })
    await bridge.unpairDevice()
    await bridge.startLive()
    await bridge.stopLive()
    await bridge.readLive({ afterSeq: 0 })

    assertPluginCallsMatchContract('GymLabHeartRate')
  })

  it('el contrato declara los estados de pulso en vivo, incluido noHeartRate', () => {
    const methods = pluginsContract.plugins.GymLabHeartRate.methods
    const states = ['idle', 'connecting', 'connected', 'lost', 'noHeartRate']
    for (const method of ['getLiveStatus', 'startLive', 'stopLive', 'readLive']) {
      expect(methods[method]!.response.state!.values).toEqual(states)
    }
  })
})
