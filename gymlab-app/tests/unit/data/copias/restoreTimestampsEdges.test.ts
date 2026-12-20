// Propósito: Bordes de la restauración (propuestos por el verificador independiente).
// Cubre: F148.5
// F148.5 (e): bordes de la restauración (propuestos por el verificador independiente).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { importBackup, type BackupFile } from '@/data/backup'
import { markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'

const OLD = '2025-01-01T08:00:00.000Z'
// R3-002: sin reloj congelado, el corte se toma al arrancar la suite (y no una fecha fija).
const STARTED_AT = Date.now()
const isRecent = (iso: unknown) => {
  const t = Date.parse(iso as string)
  return t >= STARTED_AT && t <= Date.now()
}
const file = (tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 24,
  exportedAt: OLD,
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

describe('restore (e): bordes', () => {
  it('nota legacy de journal no pisa el updatedAt restaurado', async () => {
    await importBackup(
      file({
        workouts: [{ id: 1, localDate: '2025-01-01', uid: 'w1', updatedAt: OLD }],
        sessionJournals: [{ id: 1, workoutId: 1, note: 'legacy', uid: 'j1', updatedAt: OLD }],
      }),
    )
    expect((await db.table('workouts').get(1))?.updatedAt).toBe(OLD)
    expect((await db.table('sessionJournals').get(1))?.updatedAt).toBe(OLD)
  })

  it('merge con el mismo updatedAt y contenido distinto lo conserva', async () => {
    await importBackup(file({ workouts: [{ id: 1, localDate: '2025-01-01', notes: 'a', uid: 'w1', updatedAt: OLD }] }))
    await importBackup(file({ workouts: [{ id: 1, localDate: '2025-01-01', notes: 'b', uid: 'w1', updatedAt: OLD }] }), {
      mode: 'merge',
    })
    expect(await db.table('workouts').get(1)).toMatchObject({ notes: 'b', updatedAt: OLD })
  })

  it('replace conserva el updatedAt de achievementClaims', async () => {
    await importBackup(file({ achievementClaims: [{ claimKey: 'k1', achievementId: 'a1', uid: 'c1', updatedAt: OLD }] }))
    expect((await db.table('achievementClaims').get(1))?.updatedAt).toBe(OLD)
  })

  it('una transacción ajena durante la restauración sella ahora', async () => {
    const p = importBackup(file({ mealEntries: [{ id: 1, localDate: '2025-01-01', mealType: 'lunch', updatedAt: OLD }] }))
    await db.transaction('rw', db.mealEntries, async () => {
      await db.table('mealEntries').add({ id: 9, localDate: '2025-02-02', mealType: 'lunch', updatedAt: OLD })
    })
    await p
    expect(isRecent((await db.table('mealEntries').get(9))?.updatedAt)).toBe(true)
  })

  it('una escritura anidada dos niveles dentro de la restauración también conserva updatedAt', async () => {
    await db.transaction('rw', [db.mealEntries, db.workouts], async (tx) => {
      markRestoreTransaction(tx)
      await db.transaction('rw', [db.mealEntries, db.workouts], async () => {
        await db.transaction('rw', [db.mealEntries], async () => {
          await db.table('mealEntries').add({ id: 1, localDate: '2025-01-01', mealType: 'lunch', updatedAt: OLD })
        })
      })
    })
    expect((await db.table('mealEntries').get(1))?.updatedAt).toBe(OLD)
  })
})

