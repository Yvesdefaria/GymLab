// F148.5 (c): importar respeta una fila por día — merge actualiza el día existente sin
// pisar otro día con el mismo id; replace deduplica un backup viejo en vez de abortar.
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
  it('merge: el mismo día con otro id actualiza la fila existente', async () => {
    await db.table('bodyWeight').add({ id: 1, localDate: '2026-12-01', kg: 80 })
    await importBackup(file({ bodyWeight: [{ id: 7, localDate: '2026-12-01', kg: 78 }] }), { mode: 'merge' })
    const rows = await db.table('bodyWeight').toArray()
    expect(rows.map((r) => [r.id, r.localDate, r.kg])).toEqual([[1, '2026-12-01', 78]])
  })

  it('merge: un id que ya usa otro día no pisa ese día', async () => {
    await db.table('bodyWeight').add({ id: 1, localDate: '2026-12-01', kg: 80 })
    await importBackup(file({ bodyWeight: [{ id: 1, localDate: '2026-12-09', kg: 77 }] }), { mode: 'merge' })
    const rows = (await db.table('bodyWeight').toArray()).map((r) => [r.localDate, r.kg]).sort()
    expect(rows).toEqual([
      ['2026-12-01', 80],
      ['2026-12-09', 77],
    ])
  })

  it('merge: pasos del mismo día con otro id no abortan la importación', async () => {
    await db.table('dailySteps').add({ id: 1, localDate: '2026-12-01', steps: 5000 })
    await importBackup(file({ dailySteps: [{ id: 4, localDate: '2026-12-01', steps: 9000 }] }), { mode: 'merge' })
    expect((await db.table('dailySteps').toArray()).map((r) => [r.id, r.steps])).toEqual([[1, 9000]])
  })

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

  it('merge: una fila sin localDate no aborta la importación ni pierde el resto', async () => {
    await importBackup(
      file({
        bodyWeight: [{ id: 9, kg: 70 }],
        workouts: [{ id: 1, startedAt: '2026-12-01T10:00:00.000Z', localDate: '2026-12-01' }],
      }),
      { mode: 'merge' },
    )
    expect((await db.table('bodyWeight').get(9))?.kg).toBe(70)
    expect(await db.table('workouts').count()).toBe(1)
  })

  it('merge: un uid que ya pertenece a otro día no aborta la importación', async () => {
    await db.table('bodyWeight').add({ id: 1, localDate: '2026-12-01', kg: 80, uid: 'shared' })
    await importBackup(file({ bodyWeight: [{ id: 5, localDate: '2026-12-02', kg: 79, uid: 'shared' }] }), {
      mode: 'merge',
    })
    const rows = await db.table('bodyWeight').toArray()
    expect(rows.map((r) => r.localDate).sort()).toEqual(['2026-12-01', '2026-12-02'])
    expect(new Set(rows.map((r) => r.uid)).size).toBe(2)
    expect(rows.find((r) => r.localDate === '2026-12-01')?.uid).toBe('shared')
  })
})
