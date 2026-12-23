// Propósito: Cadena completa v17 → v25 (propuesto por el verificador independiente).
// Cubre: F148.5
// F148.5 (b, c): cadena completa v17 → v25 (propuesto por el verificador independiente).
// Cubre: índices exactos tras v23, payloads intactos en las 17 tablas, uid v7 único y
// `updatedAt` con la fecha del dato (los hooks ya no re-estampan durante migraciones).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { isUidV7 } from '@/data/repositories/dexie/uid'
import { NEW_SYNCABLE_TABLES, ORIGINAL_SYNC_TABLES } from '@/domain/syncableTables'

const DB = 'GymLabDB'
const V17_STORES = {
  exercises: 'id, slug, muscleGroup', routines: 'id, slug, objective, level', routineDays: 'id, routineId',
  routineItems: 'id, routineDayId, exerciseId', workouts: 'id, startedAt, routineId, localDate',
  workoutSets: 'id, workoutId, exerciseId', papers: 'id, slug, topic', guides: 'id, slug, category',
  profile: 'id', activeProgram: 'id, routineId', prs: '++id, &[exerciseId+reps], exerciseId, reps, date',
  meta: 'key', socialProfiles: 'id, handle', posts: 'id, authorId, createdAt, type', postMedia: 'id',
  bodyWeight: 'id, localDate', dailySteps: 'id, &localDate', exerciseNotes: 'exerciseId',
  bodyMeasurements: 'id, localDate', skinfolds: 'id, localDate', sessionJournals: 'id, workoutId',
  benchmarkResults: 'id, exercise, testedAt', foods: 'id, name, category',
  mealEntries: 'id, localDate, mealType', supplements: 'id, name, active', progressPhotos: 'id, localDate',
  workoutTemplates: 'id, category', periodizationPlans: 'id, isActive, createdAt', exerciseAlias: 'from, to',
}
const ROWS: Record<string, Record<string, unknown>[]> = {
  workouts: [{ id: 1, startedAt: '2020-01-01T10:00:00.000Z', localDate: '2020-01-01', routineId: 5000 }],
  workoutSets: [{ id: 1, workoutId: 1, exerciseId: 1, reps: 5, weightKg: 100 }],
  routines: [{ id: 5000, name: 'R', slug: 'r' }], routineDays: [{ id: 1, routineId: 5000, dayIndex: 0 }],
  routineItems: [{ id: 1, routineDayId: 1, exerciseId: 1 }], bodyWeight: [{ id: 1, localDate: '2020-01-02', kg: 70 }],
  profile: [{ id: 1, name: 'Y' }], bodyMeasurements: [{ id: 1, localDate: '2020-02-01', waistCm: 80 }],
  skinfolds: [{ id: 1, localDate: '2020-02-02', tricepsMm: 10 }], dailySteps: [{ id: 1, localDate: '2020-02-03', steps: 10 }],
  mealEntries: [{ id: 1, localDate: '2020-02-04', mealType: 'lunch' }], foods: [{ id: 1, name: 'Arroz', category: 'cereal' }],
  sessionJournals: [{ id: 1, workoutId: 1, text: 'x' }],
  benchmarkResults: [{ id: 1, exercise: 'sentadilla', testedAt: '2020-02-05T09:00:00.000Z', weightKg: 100 }],
  periodizationPlans: [{ id: 1, isActive: 1, createdAt: '2020-01-05T09:00:00.000Z' }],
  workoutTemplates: [{ id: 1, category: 'fuerza' }], supplements: [{ id: 1, name: 'Creatina', active: 1 }],
  progressPhotos: [{ id: 1, localDate: '2020-02-06', dataUrl: 'data:image/png;base64,AAA' }],
}
const EXPECTED: Record<string, string[]> = {
  dailySteps: ['localDate', 'uid', 'updatedAt'], bodyMeasurements: ['localDate', 'uid', 'updatedAt'],
  skinfolds: ['localDate', 'uid', 'updatedAt'], sessionJournals: ['workoutId', 'uid', 'updatedAt'],
  benchmarkResults: ['exercise', 'testedAt', 'uid', 'updatedAt'], foods: ['name', 'category', 'uid', 'updatedAt'],
  mealEntries: ['localDate', 'mealType', 'uid', 'updatedAt'], supplements: ['name', 'active', 'uid', 'updatedAt'],
  workoutTemplates: ['category', 'uid', 'updatedAt'], periodizationPlans: ['isActive', 'createdAt', 'uid', 'updatedAt'],
}

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB)
}
beforeEach(reset)
afterEach(reset)

describe('v23 sobre una base v17', () => {
  it('conserva payloads, agrega uid v7/updatedAt con la fecha del dato y mantiene los índices', async () => {
    const legacy = new Dexie(DB)
    legacy.version(17).stores(V17_STORES)
    await legacy.open()
    for (const [t, rows] of Object.entries(ROWS)) await legacy.table(t).bulkAdd(rows)
    legacy.close()

    await db.open()
    expect(db.verno).toBe(25)
    const seen = new Set<string>()
    for (const name of [...ORIGINAL_SYNC_TABLES, ...NEW_SYNCABLE_TABLES]) {
      const rows = (await db.table(name).toArray()) as unknown as Record<string, unknown>[]
      const { uid, updatedAt, routineSlug, ...rest } = rows[0]
      // (d): el entreno apunta a la rutina 5000 del catálogo → gana su slug.
      if (name === 'workouts') expect(routineSlug).toBe('r')
      else expect(routineSlug).toBeUndefined()
      if (name === 'periodizationPlans') {
        // v25 (C8): `isActive` se normaliza a booleano derivado del puntero.
        expect(rest, name).toEqual({ ...ROWS[name][0], isActive: true })
      } else {
        expect(rest, name).toEqual(ROWS[name][0])
      }
      expect(isUidV7(uid as string), name).toBe(true)
      expect(seen.has(uid as string), name).toBe(false)
      seen.add(uid as string)
      // Orden de relleno de cada migración: v18 (originales) y v23 (nuevas).
      const r = ROWS[name][0]
      const src = (ORIGINAL_SYNC_TABLES as readonly string[]).includes(name)
        ? r.createdAt ?? r.startedAt ?? r.localDate
        : r.createdAt ?? r.testedAt ?? r.localDate
      if (src) expect(updatedAt, name).toBe(src)
    }
    for (const name of NEW_SYNCABLE_TABLES) {
      const idx = db.table(name).schema.indexes
      expect(idx.map((i) => i.name).sort(), name).toEqual([...EXPECTED[name]].sort())
      expect(idx.find((i) => i.name === 'uid')?.unique, name).toBe(true)
      if (['dailySteps', 'bodyMeasurements', 'skinfolds'].includes(name)) {
        expect(idx.find((i) => i.name === 'localDate')?.unique, name).toBe(true)
      }
    }
    expect((await db.table('progressPhotos').toArray())[0]).toEqual(ROWS.progressPhotos[0])
    // v24: peso también queda con una fila por día garantizada.
    expect(db.table('bodyWeight').schema.indexes.find((i) => i.name === 'localDate')?.unique).toBe(true)
  })
})
