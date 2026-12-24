// Propósito: Los componentes de wearables no importan Recharts ni hardcodean colores, el dominio no conserva los dispositivos placeholder y los locales tienen las claves nuevas sin las muertas, con description honesta en Más.
// Cubre: Fase 161 T5 (S2, S9) · Ejecutar: npx vitest run tests/unit/pantallas/wearables/wearableSources.test.ts
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { es } from '@/i18n/locales/es'
import { en } from '@/i18n/locales/en'

const read = (relative: string) =>
  readFileSync(join(process.cwd(), relative), 'utf8')

const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('wearables — invariantes de fuentes y locales', () => {
  it('los componentes y la página no usan Recharts ni colores hex', () => {
    const dir = join(process.cwd(), 'src/components/wearables')
    const files = readdirSync(dir)
      .filter((name) => /\.(tsx?|ts)$/.test(name))
      .map((name) => join('src/components/wearables', name))
    files.push('src/pages/WearableSyncView.tsx')
    expect(files.length).toBeGreaterThan(1)
    for (const file of files) {
      const source = stripComments(read(file))
      expect(source, file).not.toMatch(/from ['"]recharts['"]|import\(['"]recharts['"]\)/)
      expect(source, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    }
  })

  it('no quedan WEARABLE_DEVICES ni claves muertas', () => {
    const domain = stripComments(read('src/domain/wearables.ts'))
    expect(domain).not.toContain('WEARABLE_DEVICES')
    expect(domain).not.toContain('WearableDevice')
    for (const dead of ['emptyTitle', 'emptyBody', 'devicesPlanned', 'readOnDevice']) {
      expect(es.wearables as Record<string, unknown>, dead).not.toHaveProperty(dead)
      expect(en.wearables as Record<string, unknown>, dead).not.toHaveProperty(dead)
    }
  })

  it('título y entrada de Más dicen Reloj con descripción honesta sin promesa de marca', () => {
    expect(es.wearables.title).toBe('Reloj')
    expect(en.wearables.title).toBe('Watch')
    expect(es.mas.linkWearables).toBe('Reloj')
    expect(en.mas.linkWearables).toBe('Watch')
    expect(es.mas.linkWearablesDesc).toBe('Pulso, sueño y entrenos desde Health Connect')
    expect(en.mas.linkWearablesDesc).toBe('Heart rate, sleep and workouts from Health Connect')
    for (const desc of [es.mas.linkWearablesDesc, en.mas.linkWearablesDesc]) {
      expect(desc).not.toMatch(/Apple Watch|Garmin|Fitbit|Samsung/i)
    }
  })

  it('Apple Watch se queda en Pronto/Soon', () => {
    expect(es.wearables.soon).toBe('Pronto')
    expect(en.wearables.soon).toBe('Soon')
    expect(es.wearables.appleWatch).toBe('Apple Watch')
    expect(en.wearables.appleWatch).toBe('Apple Watch')
  })
})
