// Propósito: fija contra los JSON de contracts/native el snapshot TS, los defaults compartidos, el deep link del widget y las claves de SharedPreferences del contrato.
// Cubre: Fase 160 T7 (S6)
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@/domain/settings'
import { DEFAULT_STEPS_GOAL, defaultStrideFromHeight } from '@/domain/stepsTracker'
import { buildWidgetSnapshot, DEFAULT_WIDGET_STRIDE_CM } from '@/data/widgetBridge'
import { WIDGET_PASSOS_URL, extractWidgetRoute } from '@/data/widgetDeepLinks'

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'web' },
  registerPlugin: vi.fn(() => ({ update: vi.fn() })),
}))

interface FieldSchema {
  type: 'string' | 'number' | 'boolean' | 'array'
  format?: string
  unit?: string
  items?: string
  required?: boolean
}

interface WidgetSnapshotContract {
  version: number
  plugin: string
  method: string
  fields: Record<string, FieldSchema>
}

interface DefaultsContract {
  version: number
  stepsGoal: number
  strideCm: number
  language: string
}

interface DeeplinkContract {
  version: number
  widgetPassos: {
    url: string
    scheme: string
    host: string
    path: string
    alternateUrl: string
  }
}

interface PrefsContract {
  version: number
  files: Record<string, { keys: Record<string, { type: string; default: unknown }> }>
}

const contractsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../contracts/native')
const readContract = <T>(name: string): T =>
  JSON.parse(readFileSync(join(contractsDir, name), 'utf8')) as T

const widgetSnapshot = readContract<WidgetSnapshotContract>('widget-snapshot.json')
const defaults = readContract<DefaultsContract>('defaults.json')
const deeplink = readContract<DeeplinkContract>('deeplink.json')
const prefs = readContract<PrefsContract>('prefs-keys.json')

const formatPattern = (format: string): RegExp =>
  new RegExp(
    '^' +
      format
        .replaceAll('YYYY', '\\d{4}')
        .replaceAll('MM', '\\d{2}')
        .replaceAll('DD', '\\d{2}') +
      '$',
  )

describe('contratos de valores de la frontera', () => {
  it('los contratos están versionados', () => {
    expect(widgetSnapshot.version).toBe(1)
    expect(defaults.version).toBe(1)
    expect(deeplink.version).toBe(1)
    expect(prefs.version).toBe(1)
  })

  it('buildWidgetSnapshot devuelve exactamente los campos y tipos del contrato', () => {
    expect(widgetSnapshot.plugin).toBe('GymLabWidget')
    expect(widgetSnapshot.method).toBe('update')
    const snapshot = buildWidgetSnapshot(8_432.6, 9_000, '2026-12-19', 72.5)
    expect(Object.keys(snapshot).sort()).toEqual(Object.keys(widgetSnapshot.fields).sort())

    for (const [field, schema] of Object.entries(widgetSnapshot.fields)) {
      const value = (snapshot as unknown as Record<string, unknown>)[field]
      expect(typeof value, field).toBe(schema.type)
      if (schema.format === 'integer') {
        expect(Number.isInteger(value), field).toBe(true)
      }
      if (schema.format === 'float') {
        expect(Number.isFinite(value), field).toBe(true)
      }
      if (schema.format?.includes('YYYY')) {
        expect(String(value), field).toMatch(formatPattern(schema.format))
      }
    }
  })

  it('los defaults compartidos coinciden con dominio, puente y prefs', () => {
    expect(DEFAULT_STEPS_GOAL).toBe(defaults.stepsGoal)
    expect(DEFAULT_WIDGET_STRIDE_CM).toBe(defaults.strideCm)
    expect(defaultStrideFromHeight(null)).toBe(defaults.strideCm)
    expect(DEFAULT_SETTINGS.language).toBe(defaults.language)

    const fallback = buildWidgetSnapshot(undefined, 0, '2026-12-19', 0)
    expect(fallback.goal).toBe(defaults.stepsGoal)
    expect(fallback.strideCm).toBe(defaults.strideCm)
    expect(prefs.files.gymlab_widget.keys.goal.default).toBe(defaults.stepsGoal)
    expect(prefs.files.gymlab_widget.keys.strideCm.default).toBe(defaults.strideCm)
    expect(prefs.files.gymlab_live_steps.keys.lang.default).toBe(defaults.language)
  })

  it('el deep link del widget coincide con el contrato y resuelve a su ruta', () => {
    const spec = deeplink.widgetPassos
    expect(WIDGET_PASSOS_URL).toBe(spec.url)
    expect(spec.path).toBe('/pasos')

    const parsed = new URL(spec.url)
    expect(parsed.protocol).toBe(`${spec.scheme}:`)
    expect(parsed.host).toBe(spec.host)
    expect(extractWidgetRoute(spec.url)).toBe(spec.path)
    expect(extractWidgetRoute(spec.alternateUrl)).toBe(spec.path)
  })

  it('los campos del snapshot y el payload de idioma existen en las prefs del contrato', () => {
    expect(Object.keys(prefs.files).sort()).toEqual([
      'gymlab_live_steps',
      'gymlab_live_steps_samples',
      'gymlab_telemetry',
      'gymlab_widget',
      'gymlab_widget_debug',
    ])
    const widgetPrefs = prefs.files.gymlab_widget.keys
    for (const field of Object.keys(widgetSnapshot.fields)) {
      expect(widgetPrefs).toHaveProperty(field)
    }
    expect(prefs.files.gymlab_live_steps.keys).toHaveProperty('lang')
  })
})
