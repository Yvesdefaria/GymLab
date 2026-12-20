// Propósito: El resolver solo necesita `routineDays` cuando hay un día que leer.
// Cubre: resolve catalog slugs without routineDays when there is no day
// Cierre pre-push S5: el resolver solo necesita `routineDays` cuando hay un día que leer.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { resolveCatalogRef } from '@/data/repositories/dexie/catalogRefs'

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}
beforeEach(async () => {
  await reset()
  await db.open()
  await db.routines.add({ id: 1, slug: 'ppl-volumen', uid: 'r1' } as never)
  await db.routineDays.add({ id: 5, routineId: 1, dayIndex: 2, uid: 'd1' } as never)
})
afterEach(reset)

describe('resolveCatalogRef', () => {
  it('sin día, resuelve el slug en una transacción que solo incluye routines', async () => {
    const ref = await db.transaction('r', db.routines, () => resolveCatalogRef(1))
    expect(ref).toEqual({ routineSlug: 'ppl-volumen' })
  })

  it('con día, en una transacción sin routineDays sigue sin resolver (comportamiento previo)', async () => {
    const ref = await db.transaction('r', db.routines, () => resolveCatalogRef(1, 5))
    expect(ref).toEqual({})
  })

  it('fuera de una transacción resuelve slug y dayIndex (comportamiento previo)', async () => {
    expect(await resolveCatalogRef(1, 5)).toEqual({ routineSlug: 'ppl-volumen', dayIndex: 2 })
  })

  it('en una transacción sin routines no resuelve nada (comportamiento previo)', async () => {
    const ref = await db.transaction('r', db.workouts, () => resolveCatalogRef(1))
    expect(ref).toEqual({})
  })
})
