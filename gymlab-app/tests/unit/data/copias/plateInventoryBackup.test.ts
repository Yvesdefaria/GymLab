// Propósito: Copia vieja sin inventario en libras se restaura sin error y el inventario kg/lb queda independiente (S1), sin subir versión de Dexie.
// Cubre: Fase 160 T5 (S1) · Ejecutar: npm test -- plateInventoryBackup
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { metaRepo } from '@/data/repositories/dexie/metaRepo'
import { restoreBackup } from '@/data/maintenance/restore'
import { SETTINGS_META_KEY, type AppSettings } from '@/domain/settings'
import type { BackupFile } from '@/data/backup'

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await Dexie.delete('GymLabBackup')
}

beforeEach(reset)
afterEach(reset)

const oldBackup = (): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 27,
  exportedAt: '2026-12-20T00:00:00.000Z',
  tables: {
    meta: [
      {
        key: SETTINGS_META_KEY,
        value: JSON.stringify({
          language: 'es',
          units: 'lb',
          plateInventory: { '20': 2 },
        }),
      },
    ],
  },
})

describe('copia vieja sin inventario en libras', () => {
  it('restaura sin error y conserva el inventario kg mientras el de lb queda ausente', async () => {
    const result = await restoreBackup('overwrite', oldBackup())
    expect(result.status).toBe('overwritten')
    const settings = await metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {})
    expect(settings.units).toBe('lb')
    expect(settings.plateInventory).toEqual({ '20': 2 })
    expect(settings.plateInventoryLb).toBeUndefined()

    await metaRepo.setJson(SETTINGS_META_KEY, {
      ...settings,
      plateInventoryLb: { '45': 3 },
    })
    const next = await metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {})
    expect(next.plateInventory).toEqual({ '20': 2 })
    expect(next.plateInventoryLb).toEqual({ '45': 3 })
  })
})
