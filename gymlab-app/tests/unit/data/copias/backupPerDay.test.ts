// Propósito: Importar respeta una fila por día — merge actualiza el día existente sin pisar otro día con el mismo id; replace deduplica un backup viejo en vez de abortar.
// Cubre: F148.5
// F148.5 (c): importar respeta una fila por día — merge actualiza el día existente sin
// pisar otro día con el mismo id; replace deduplica un backup viejo en vez de abortar.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { importBackup, type BackupFile } from '@/data/backup'
import { dedupeByLocalDate } from '@/domain/perDayTables'

const OLDER = '2026-12-01T08:00:00.000Z'
const NEWER = '2026-12-02T08:00:00.000Z'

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
    await importBackup(
      file({
        bodyWeight: [
          { id: 7, localDate: '2026-12-01', kg: 78, updatedAt: '2999-01-01T00:00:00.000Z' },
        ],
      }),
      { mode: 'merge' },
    )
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
    await importBackup(
      file({
        dailySteps: [
          { id: 4, localDate: '2026-12-01', steps: 9000, updatedAt: '2999-01-01T00:00:00.000Z' },
        ],
      }),
      { mode: 'merge' },
    )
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

const PER_DAY_ROWS = [
  ['bodyWeight', { kg: 80 }, { kg: 78 }],
  ['bodyMeasurements', { waistCm: 82 }, { waistCm: 80 }],
  ['skinfolds', { tricepsMm: 10 }, { tricepsMm: 12 }],
  ['dailySteps', { steps: 9000 }, { steps: 4000 }],
] as const

describe('merge por día: gana la última escritura y conserva la identidad local', () => {
  it.each(PER_DAY_ROWS)(
    'merge: una copia más vieja no pisa el día local más reciente en %s',
    async (table, localFields, backupFields) => {
      const localRow = {
        id: 1,
        localDate: '2026-12-01',
        ...localFields,
        uid: 'local-uid',
        updatedAt: NEWER,
      }
      await importBackup(file({ [table]: [localRow] }))
      await importBackup(
        file({
          [table]: [
            {
              id: 7,
              localDate: '2026-12-01',
              ...backupFields,
              uid: 'backup-uid',
              updatedAt: OLDER,
            },
          ],
        }),
        { mode: 'merge' },
      )
      expect(await db.table(table).toArray()).toEqual([localRow])
    },
  )

  it.each(PER_DAY_ROWS)(
    'merge: una copia más reciente reemplaza el día en %s y conserva id y uid locales',
    async (table, localFields, backupFields) => {
      await importBackup(
        file({
          [table]: [
            {
              id: 1,
              localDate: '2026-12-01',
              ...localFields,
              uid: 'local-uid',
              updatedAt: OLDER,
            },
          ],
        }),
      )
      await importBackup(
        file({
          [table]: [
            {
              id: 7,
              localDate: '2026-12-01',
              ...backupFields,
              uid: 'backup-uid',
              updatedAt: NEWER,
            },
          ],
        }),
        { mode: 'merge' },
      )
      expect(await db.table(table).toArray()).toEqual([
        {
          id: 1,
          localDate: '2026-12-01',
          ...backupFields,
          uid: 'local-uid',
          updatedAt: NEWER,
        },
      ])
    },
  )

  it('merge: una copia v22 sin uid sobre un día existente conserva el uid local', async () => {
    await importBackup(
      file({
        bodyWeight: [
          { id: 1, localDate: '2026-12-01', kg: 80, uid: 'local-uid', updatedAt: OLDER },
        ],
      }),
    )
    await importBackup(
      file({ bodyWeight: [{ id: 7, localDate: '2026-12-01', kg: 79, updatedAt: NEWER }] }),
      { mode: 'merge' },
    )
    expect(await db.table('bodyWeight').toArray()).toEqual([
      { id: 1, localDate: '2026-12-01', kg: 79, uid: 'local-uid', updatedAt: NEWER },
    ])
  })

  it('merge: con igual updatedAt desempata por createdAt igual que dedupeByLocalDate', async () => {
    const localRow = {
      id: 10,
      localDate: '2026-12-01',
      kg: 80,
      uid: 'local-uid',
      updatedAt: NEWER,
      createdAt: OLDER,
    }
    const backupRow = {
      id: 2,
      localDate: '2026-12-01',
      kg: 78,
      uid: 'backup-uid',
      updatedAt: NEWER,
      createdAt: NEWER,
    }
    expect(dedupeByLocalDate([localRow, backupRow]).kept[0].kg).toBe(78)

    await importBackup(file({ bodyWeight: [localRow] }))
    await importBackup(file({ bodyWeight: [backupRow] }), { mode: 'merge' })
    expect(await db.table('bodyWeight').toArray()).toEqual([
      { ...backupRow, id: 10, uid: 'local-uid' },
    ])
  })

  it.each([
    ['el id local es mayor y gana la fila local', 10, 2, 80],
    ['el id de la copia es mayor y gana la copia', 2, 10, 78],
  ])(
    'merge: en empate total de fechas %s, igual que dedupeByLocalDate',
    async (_name, localId, backupId, winningKg) => {
      const timestamps = { updatedAt: NEWER, createdAt: OLDER }
      const localRow = {
        id: localId,
        localDate: '2026-12-01',
        kg: 80,
        uid: 'local-uid',
        ...timestamps,
      }
      const backupRow = {
        id: backupId,
        localDate: '2026-12-01',
        kg: 78,
        uid: 'backup-uid',
        ...timestamps,
      }
      expect(dedupeByLocalDate([localRow, backupRow]).kept[0].kg).toBe(winningKg)

      await importBackup(file({ bodyWeight: [localRow] }))
      await importBackup(file({ bodyWeight: [backupRow] }), { mode: 'merge' })
      expect((await db.table('bodyWeight').toArray())[0].kg).toBe(winningKg)
    },
  )
})
