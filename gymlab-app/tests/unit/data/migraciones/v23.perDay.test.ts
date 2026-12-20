// Propósito: V23 deja una fila por día en peso, medidas y pliegues; v24 lo garantiza con un índice único.
// Cubre: F148.5
// F148.5 (c): v23 deja una fila por día en peso, medidas y pliegues; v24 lo garantiza
// con un índice único. Las descartadas quedan en la copia previa y contadas en meta.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'

const DB_NAME = 'GymLabDB'
const V22_STORES = {
  bodyWeight: 'id, localDate, &uid, updatedAt',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  mealEntries: 'id, localDate, mealType',
  meta: 'key',
}

const seed = async (rows: Record<string, Record<string, unknown>[]>) => {
  const legacy = new Dexie(DB_NAME)
  legacy.version(22).stores(V22_STORES)
  await legacy.open()
  for (const [t, r] of Object.entries(rows)) await legacy.table(t).bulkAdd(r)
  legacy.close()
}

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
}
beforeEach(reset)
afterEach(reset)

describe('v23: una fila por día', () => {
  it('conserva la más reciente por día y cuenta las descartadas en meta', async () => {
    await seed({
      bodyWeight: [
        { id: 1, localDate: '2026-12-01', kg: 80, uid: 'a', updatedAt: '2026-12-01T08:00:00.000Z' },
        { id: 2, localDate: '2026-12-01', kg: 79, uid: 'b', updatedAt: '2026-12-01T21:00:00.000Z' },
        { id: 3, localDate: '2026-12-02', kg: 79.5, uid: 'c', updatedAt: '2026-12-02T08:00:00.000Z' },
      ],
      bodyMeasurements: [
        { id: 1, localDate: '2026-12-03', createdAt: '2026-12-03T09:00:00.000Z', waistCm: 81 },
        { id: 2, localDate: '2026-12-03', createdAt: '2026-12-03T07:00:00.000Z', waistCm: 82 },
      ],
      skinfolds: [
        { id: 1, localDate: '2026-12-04' },
        { id: 2, localDate: '2026-12-04' },
        { id: 3, localDate: '2026-12-04' },
      ],
      mealEntries: [
        { id: 1, localDate: '2026-12-05', mealType: 'lunch' },
        { id: 2, localDate: '2026-12-05', mealType: 'dinner' },
        { id: 3, localDate: '2026-12-05', mealType: 'snack' },
      ],
    })
    await db.open()
    expect((await db.table('bodyWeight').toArray()).map((r) => [r.id, r.kg])).toEqual([
      [2, 79],
      [3, 79.5],
    ])
    expect((await db.table('bodyMeasurements').toArray()).map((r) => r.waistCm)).toEqual([81])
    expect((await db.table('skinfolds').toArray()).map((r) => r.id)).toEqual([3])
    expect(await db.table('mealEntries').count()).toBe(3)
    const dropped = await db.table('meta').get('migrationV23Dropped')
    expect(JSON.parse(dropped.value)).toEqual({ bodyWeight: 1, bodyMeasurements: 1, skinfolds: 2 })
  })

  it('sin duplicados no toca nada ni escribe el contador', async () => {
    await seed({ bodyWeight: [{ id: 1, localDate: '2026-12-01', kg: 80, uid: 'a' }] })
    await db.open()
    expect(await db.table('bodyWeight').count()).toBe(1)
    expect(await db.table('meta').get('migrationV23Dropped')).toBeUndefined()
  })
})

describe('v24: índice único por día', () => {
  it.each(['bodyWeight', 'bodyMeasurements', 'skinfolds'])('%s rechaza un segundo registro del mismo día', async (table) => {
    await db.open()
    await db.table(table).add({ id: 1, localDate: '2026-12-10' })
    await expect(db.table(table).add({ id: 2, localDate: '2026-12-10' })).rejects.toThrow()
    expect(await db.table(table).count()).toBe(1)
  })

  it('la migración no borra filas sin localDate', async () => {
    await seed({ bodyWeight: [{ id: 1, kg: 80, uid: 'a' }, { id: 2, kg: 81, uid: 'b' }] })
    await db.open()
    expect(await db.table('bodyWeight').count()).toBe(2)
  })
})
