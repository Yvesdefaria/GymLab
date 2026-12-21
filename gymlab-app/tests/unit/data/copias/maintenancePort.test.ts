// Propósito: El puerto de mantenimiento encapsula las transacciones de mantenimiento (incluida la marca de restauración) y el pipeline post-import corre en el orden declarado; el tipo de importBackup ya no acepta la rama merge.
// Cubre: Fase 160 Ola 2 (S2, S3)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { dexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { importBackup } from '@/data/maintenance/importBackup'
import type { ImportStep } from '@/data/maintenance/postImport'

const OLD = '2025-01-01T08:00:00.000Z'
const file = (tables: Record<string, unknown[]>) => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 24,
  exportedAt: '2026-12-12T00:00:00.000Z',
  tables,
})

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}
beforeEach(async () => {
  await reset()
  await db.open()
})
afterEach(reset)

describe('dexieMaintenance', () => {
  it('write con restore conserva el updatedAt de las filas insertadas', async () => {
    await dexieMaintenance.write(
      ['mealEntries'],
      async (tx) => {
        await tx.table('mealEntries').bulkAdd([
          { id: 1, localDate: '2025-01-01', mealType: 'lunch', updatedAt: OLD },
        ])
      },
      { restore: true },
    )
    expect((await db.table('mealEntries').get(1))?.updatedAt).toBe(OLD)
  })

  it('write sin restore sella la hora actual', async () => {
    const started = Date.now()
    await dexieMaintenance.write(['mealEntries'], async (tx) => {
      await tx.table('mealEntries').bulkAdd([
        { id: 2, localDate: '2025-01-01', mealType: 'lunch', updatedAt: OLD },
      ])
    })
    const stamp = (await db.table('mealEntries').get(2))?.updatedAt as string
    expect(Date.parse(stamp)).toBeGreaterThanOrEqual(started)
  })
})

describe('importBackup', () => {
  it('ejecuta los pasos post-import en el orden declarado', async () => {
    const order: string[] = []
    const steps: ImportStep[] = [
      {
        name: 'primero',
        run: async () => {
          order.push('primero')
        },
      },
      {
        name: 'segundo',
        run: async () => {
          order.push('segundo')
        },
      },
    ]
    const imported = await importBackup(file({ foods: [{ id: 7 }] }), {}, { steps })
    expect(imported).toBe(1)
    expect(order).toEqual(['primero', 'segundo'])
    expect(await db.table('foods').count()).toBe(1)
  })

  it('el tipo de opciones no acepta la rama merge retirada', () => {
    const call = (): Promise<number> => {
      // @ts-expect-error mode 'merge' ya no existe tras Fase 160
      return importBackup(file({}), { mode: 'merge' })
    }
    expect(typeof call).toBe('function')
  })
})
