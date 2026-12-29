// Propósito: actualizar el catálogo conserva los ejercicios que el usuario añadió a una rutina predefinida.
// Cubre: F98.3 + actualización desde la versión publicada · Ejecutar: npx vitest run tests/unit/data/ejercicios/reseederCatalogAdditions.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { db, SEED_VERSION } from '@/data/repositories/dexie/db'
import { CUSTOM_ID_BASE, routineRepo } from '@/data/repositories/dexie/routineRepo'
import { ensureSeeded } from '@/data/seed/reseeder'
import { seedRoutineDays, seedRoutineItems } from '@/data/seed/routines'

const day = seedRoutineDays[0]!
const added = { exerciseId: 1, targetSets: 3, targetReps: 10, restSec: 90, order: 0 }

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}
beforeEach(async () => {
  await reset()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
  await db.open()
  await ensureSeeded()
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await reset()
})

it('conserva el añadido en su día y con su orden, sin duplicar los del catálogo', async () => {
  const id = await routineRepo.addItem(day.id, added)
  const before = await db.routineItems.get(id)
  await db.meta.put({ key: 'seedVersion', value: '33' })

  await ensureSeeded()

  expect(await db.routineItems.get(id)).toEqual(before)
  expect(await db.routineItems.count()).toBe(seedRoutineItems.length + 1)
  expect((await db.meta.get('seedVersion'))?.value).toBe(SEED_VERSION)
})

it('un añadido a un día que ya no existe en el catálogo no impide actualizar', async () => {
  await db.routineItems.add({ ...added, id: CUSTOM_ID_BASE + 5, routineDayId: 9_999 })
  await db.meta.put({ key: 'seedVersion', value: '33' })
  await ensureSeeded()
  expect(await db.routineItems.count()).toBe(seedRoutineItems.length)
})

it('los números del catálogo nunca invaden el rango del usuario', () => {
  for (const row of [...seedRoutineDays, ...seedRoutineItems]) expect(row.id).toBeLessThan(CUSTOM_ID_BASE)
})
