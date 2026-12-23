// Propósito: V23 da identidad (`uid` v7 + `updatedAt`) a las tablas que van a sincronizar.
// Cubre: F148.5
// F148.5 (b): v23 da identidad (`uid` v7 + `updatedAt`) a las tablas que van a sincronizar.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { isUidV7 } from '@/data/repositories/dexie/uid'
import { SYNC_TABLES } from '@/data/repositories/dexie/schema'
import { NEW_SYNCABLE_TABLES, SYNCABLE_TABLES } from '@/domain/syncableTables'

const DB_NAME = 'GymLabDB'

// Índices vigentes en v22 de las tablas que v23 toca (migrations.ts, última declaración: v15).
const V22_STORES: Record<string, string> = {
  dailySteps: 'id, &localDate',
  bodyMeasurements: 'id, localDate',
  skinfolds: 'id, localDate',
  sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt',
  foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType',
  supplements: 'id, name, active',
  workoutTemplates: 'id, category',
  periodizationPlans: 'id, isActive, createdAt',
  progressPhotos: 'id, localDate',
}

const ROWS: Record<string, Record<string, unknown>[]> = {
  dailySteps: [{ id: 1, localDate: '2026-12-01', steps: 9000 }],
  bodyMeasurements: [{ id: 1, localDate: '2026-12-01', createdAt: '2026-12-01T08:00:00.000Z', waistCm: 80 }],
  skinfolds: [{ id: 1, localDate: '2026-12-02', createdAt: '2026-12-02T08:00:00.000Z' }],
  sessionJournals: [{ id: 1, workoutId: 3, createdAt: '2026-12-03T08:00:00.000Z', text: 'bien' }],
  benchmarkResults: [{ id: 1, exercise: 'sentadilla', testedAt: '2026-12-04T08:00:00.000Z', kg: 100 }],
  foods: [{ id: 1, name: 'Arroz', category: 'cereal' }],
  mealEntries: [
    { id: 1, localDate: '2026-12-05', mealType: 'lunch', createdAt: '2026-12-05T13:00:00.000Z' },
    { id: 2, localDate: '2026-12-05', mealType: 'dinner', createdAt: '2026-12-05T21:00:00.000Z' },
  ],
  supplements: [{ id: 1, name: 'Creatina', active: 1, createdAt: '2026-11-01T08:00:00.000Z' }],
  workoutTemplates: [{ id: 1, category: 'fuerza', name: 'Full body' }],
  periodizationPlans: [{ id: 1, isActive: 1, createdAt: '2026-10-01T08:00:00.000Z', name: 'Bloque' }],
  progressPhotos: [{ id: 1, localDate: '2026-12-06', dataUrl: 'data:image/png;base64,AAA' }],
}

const seedV22 = async () => {
  const legacy = new Dexie(DB_NAME)
  legacy.version(22).stores(V22_STORES)
  await legacy.open()
  for (const [table, rows] of Object.entries(ROWS)) await legacy.table(table).bulkAdd(rows)
  legacy.close()
}

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
}

beforeEach(reset)
afterEach(reset)

describe('SYNCABLE_TABLES', () => {
  it('suma a las 7 tablas originales las nuevas y achievementClaims, sin fotos', () => {
    expect(SYNCABLE_TABLES).toEqual([...SYNC_TABLES, ...NEW_SYNCABLE_TABLES, 'achievementClaims'])
    expect([...NEW_SYNCABLE_TABLES].sort()).toEqual(
      [
        'benchmarkResults',
        'bodyMeasurements',
        'dailySteps',
        'foods',
        'mealEntries',
        'periodizationPlans',
        'sessionJournals',
        'skinfolds',
        'supplements',
        'workoutTemplates',
      ].sort(),
    )
    expect(SYNCABLE_TABLES as readonly string[]).not.toContain('progressPhotos')
  })
})

describe('migración v23', () => {
  it('cada fila de las tablas nuevas recibe un uid v7 único y updatedAt sin perder campos', async () => {
    await seedV22()
    await db.open()
    const seen = new Set<string>()
    for (const table of NEW_SYNCABLE_TABLES) {
      const rows = (await db.table(table).toArray()) as Record<string, unknown>[]
      expect(rows).toHaveLength(ROWS[table].length)
      rows.forEach((row, i) => {
        const original = ROWS[table][i]
        expect(isUidV7(row.uid as string)).toBe(true)
        expect(seen.has(row.uid as string)).toBe(false)
        seen.add(row.uid as string)
        const expectedUpdatedAt = original.createdAt ?? original.testedAt ?? original.localDate
        if (expectedUpdatedAt) expect(row.updatedAt).toBe(expectedUpdatedAt)
        else expect(typeof row.updatedAt).toBe('string')
        const { uid: _uid, updatedAt: _updatedAt, ...rest } = row
        if (table === 'periodizationPlans') {
          // v25 (C8): `isActive` se normaliza a booleano derivado del puntero.
          expect(rest).toEqual({ ...original, isActive: true })
        } else {
          expect(rest).toEqual(original)
        }
      })
    }
  })

  it('las fotos de progreso no reciben identidad de sync', async () => {
    await seedV22()
    await db.open()
    const [photo] = (await db.table('progressPhotos').toArray()) as Record<string, unknown>[]
    expect(photo).toEqual(ROWS.progressPhotos[0])
  })

  it('el uid queda indexado como único en las tablas nuevas', async () => {
    await seedV22()
    await db.open()
    const [meal] = (await db.table('mealEntries').toArray()) as { id: number; uid: string }[]
    expect((await db.table('mealEntries').where('uid').equals(meal.uid).first())?.id).toBe(meal.id)
    await expect(
      db.table('mealEntries').add({ id: 99, localDate: '2026-12-07', mealType: 'snack', uid: meal.uid }),
    ).rejects.toThrow()
  })

  it('un alta nueva en una tabla sincronizable recibe uid y updatedAt por el hook', async () => {
    await db.open()
    await db.table('mealEntries').add({ id: 1, localDate: '2026-12-08', mealType: 'lunch' })
    const row = (await db.table('mealEntries').get(1)) as Record<string, unknown>
    expect(isUidV7(row.uid as string)).toBe(true)
    expect(typeof row.updatedAt).toBe('string')
  })

  it('un alta en fotos de progreso no recibe uid', async () => {
    await db.open()
    await db.table('progressPhotos').add({ id: 1, localDate: '2026-12-08', dataUrl: 'x' })
    expect((await db.table('progressPhotos').get(1)) as Record<string, unknown>).not.toHaveProperty('uid')
  })

  it('después de migrar, editar una fila sí actualiza updatedAt', async () => {
    await seedV22()
    await db.open()
    await db.table('mealEntries').update(1, { mealType: 'brunch' })
    const row = (await db.table('mealEntries').get(1)) as Record<string, unknown>
    expect(row.updatedAt).not.toBe('2026-12-05T13:00:00.000Z')
    expect(Date.parse(row.updatedAt as string)).toBeGreaterThan(Date.parse('2026-12-10T00:00:00.000Z'))
  })
})

