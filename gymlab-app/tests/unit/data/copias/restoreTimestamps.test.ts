// Propósito: Restaurar un backup conserva el `updatedAt` original de cada fila (C5); cualquier otra escritura sigue estampando la hora actual (si no, un backup viejo le ganaría a ediciones reales con «gana lo más reciente», C7).
// Cubre: F148.5
// F148.5 (e): restaurar un backup conserva el `updatedAt` original de cada fila (C5);
// cualquier otra escritura sigue estampando la hora actual (si no, un backup viejo le
// ganaría a ediciones reales con «gana lo más reciente», C7).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { importBackup, type BackupFile } from '@/data/backup'

const OLD = '2025-01-01T08:00:00.000Z'
const file = (tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 24,
  exportedAt: '2026-12-12T00:00:00.000Z',
  tables,
})
// R3-002: sin reloj congelado, el corte se toma al arrancar la suite (y no una fecha fija).
const STARTED_AT = Date.now()
const isRecent = (iso: unknown) => {
  const t = Date.parse(iso as string)
  return t >= STARTED_AT && t <= Date.now()
}

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}
beforeEach(async () => {
  await reset()
  await db.open()
})
afterEach(reset)

describe('updatedAt al escribir', () => {
  it('un alta normal con updatedAt viejo se estampa con la hora actual', async () => {
    await db.table('mealEntries').add({ id: 1, localDate: '2026-12-01', mealType: 'lunch', updatedAt: OLD })
    expect(isRecent((await db.table('mealEntries').get(1))?.updatedAt)).toBe(true)
  })

  it('restaurar (replace) conserva el updatedAt de cada fila', async () => {
    await importBackup(
      file({
        workouts: [{ id: 1, startedAt: OLD, localDate: '2025-01-01', uid: 'w1', updatedAt: OLD }],
        mealEntries: [{ id: 1, localDate: '2025-01-01', mealType: 'lunch', uid: 'm1', updatedAt: OLD }],
      }),
    )
    expect((await db.table('workouts').get(1))?.updatedAt).toBe(OLD)
    expect((await db.table('mealEntries').get(1))?.updatedAt).toBe(OLD)
  })

  it('restaurar (merge) sobre una fila existente conserva el updatedAt del backup', async () => {
    await db.table('workouts').add({ id: 1, startedAt: OLD, localDate: '2025-01-01', notes: 'a' })
    await importBackup(
      file({ workouts: [{ id: 1, startedAt: OLD, localDate: '2025-01-01', notes: 'b', uid: 'w1', updatedAt: OLD }] }),
      { mode: 'merge' },
    )
    expect(await db.table('workouts').get(1)).toMatchObject({ notes: 'b', updatedAt: OLD })
  })

  it('una fila restaurada sin updatedAt recibe la hora actual', async () => {
    await importBackup(file({ mealEntries: [{ id: 1, localDate: '2025-01-01', mealType: 'lunch' }] }))
    expect(isRecent((await db.table('mealEntries').get(1))?.updatedAt)).toBe(true)
  })

  it('después de restaurar, editar vuelve a estampar la hora actual', async () => {
    await importBackup(file({ mealEntries: [{ id: 1, localDate: '2025-01-01', mealType: 'lunch', updatedAt: OLD }] }))
    await db.table('mealEntries').update(1, { mealType: 'dinner' })
    expect(isRecent((await db.table('mealEntries').get(1))?.updatedAt)).toBe(true)
  })
})
