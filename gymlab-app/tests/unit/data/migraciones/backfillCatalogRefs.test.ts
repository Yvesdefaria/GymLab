// Propósito: `backfillCatalogRefs` completa cada campo que falte por separado.
// Cubre: fill dayIndex on catalog refs that already carry a slug
// Cierre pre-push S4: `backfillCatalogRefs` completa cada campo que falte por separado.
// Una fila que ya tiene `routineSlug` pero no `dayIndex` también recibe su `dayIndex`.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backfillCatalogRefs } from '@/data/migrations/backfillCatalogRefs'

const NAME = 'BackfillCatalogRefsTest'
let db: Dexie

const tables = () => ({
  routines: db.table('routines'),
  routineDays: db.table('routineDays'),
  workouts: db.table('workouts'),
  activeProgram: db.table('activeProgram'),
})

beforeEach(async () => {
  await Dexie.delete(NAME)
  db = new Dexie(NAME)
  db.version(1).stores({ routines: 'id', routineDays: 'id', workouts: 'id', activeProgram: 'id' })
  await db.open()
  await db.table('routines').bulkAdd([{ id: 1, slug: 'ppl-volumen' }])
  await db.table('routineDays').bulkAdd([{ id: 5, routineId: 1, dayIndex: 2 }])
})
afterEach(async () => {
  db.close()
  await Dexie.delete(NAME)
})

describe('backfillCatalogRefs', () => {
  it('completa dayIndex en una fila que ya tiene routineSlug, sin tocar el slug', async () => {
    await db.table('workouts').add({ id: 1, routineId: 1, routineDayId: 5, routineSlug: 'ppl-volumen' })
    await db.table('activeProgram').add({ id: 1, routineId: 1, routineDayId: 5, routineSlug: 'slug-previo' })

    const unresolved = await backfillCatalogRefs(tables())

    expect(unresolved).toEqual({})
    expect(await db.table('workouts').get(1)).toEqual({
      id: 1, routineId: 1, routineDayId: 5, routineSlug: 'ppl-volumen', dayIndex: 2,
    })
    expect(await db.table('activeProgram').get(1)).toEqual({
      id: 1, routineId: 1, routineDayId: 5, routineSlug: 'slug-previo', dayIndex: 2,
    })
  })

  it('sigue completando slug y dayIndex en una fila sin ninguno (comportamiento previo)', async () => {
    await db.table('workouts').add({ id: 2, routineId: 1, routineDayId: 5 })

    expect(await backfillCatalogRefs(tables())).toEqual({})
    expect(await db.table('workouts').get(2)).toEqual({
      id: 2, routineId: 1, routineDayId: 5, routineSlug: 'ppl-volumen', dayIndex: 2,
    })
  })

  it('nunca pisa un slug o dayIndex existente', async () => {
    const row = { id: 3, routineId: 1, routineDayId: 5, routineSlug: 'otro', dayIndex: 7 }
    await db.table('workouts').add(row)

    expect(await backfillCatalogRefs(tables())).toEqual({})
    expect(await db.table('workouts').get(3)).toEqual(row)
  })

  it('cuenta como huérfana solo la fila sin slug cuya rutina no está en el catálogo', async () => {
    await db.table('workouts').bulkAdd([
      { id: 4, routineId: 2, routineDayId: null },
      { id: 5, routineId: 2, routineDayId: null, routineSlug: 'ya-tenia' },
    ])

    expect(await backfillCatalogRefs(tables())).toEqual({ workouts: 1 })
    expect(await db.table('workouts').get(5)).toEqual({ id: 5, routineId: 2, routineDayId: null, routineSlug: 'ya-tenia' })
  })
})
