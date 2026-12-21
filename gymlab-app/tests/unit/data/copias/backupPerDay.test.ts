// Propósito: Importar respeta una fila por día: reemplazar deduplica un backup viejo en vez de abortar.
// Cubre: F148.5
// F148.5 (c): importar respeta una fila por día — replace deduplica un backup viejo en
// vez de abortar. La rama merge se retiró en Fase 160 (Ola 2), junto con sus casos.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { importBackup, type BackupFile } from '@/data/backup'

const file = (tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 22,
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

describe('importBackup y una fila por día', () => {
  it('replace: un backup viejo con dos registros el mismo día se restaura con el más reciente', async () => {
    await importBackup(
      file({
        skinfolds: [
          { id: 1, localDate: '2026-12-01', createdAt: '2026-12-01T08:00:00.000Z', tricepsMm: 10 },
          { id: 2, localDate: '2026-12-01', createdAt: '2026-12-01T20:00:00.000Z', tricepsMm: 11 },
        ],
      }),
    )
    expect((await db.table('skinfolds').toArray()).map((r) => r.tricepsMm)).toEqual([11])
  })
})
