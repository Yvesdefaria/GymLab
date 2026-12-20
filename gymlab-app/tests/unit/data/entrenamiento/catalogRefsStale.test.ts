// Propósito: R3-002/R3-003 — al copiar un entreno o programa existente, los campos derivados (routineSlug/dayIndex) no deben sobrevivir cuando la nueva referencia no los resuelve (entreno libre, rutina propia o día de otra rutina).
// Cubre: F148.5
// F148.5 (d): R3-002/R3-003 — al copiar un entreno o programa existente, los campos
// derivados (routineSlug/dayIndex) no deben sobrevivir cuando la nueva referencia no
// los resuelve (entreno libre, rutina propia o día de otra rutina).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { workoutRepo } from '@/data/repositories/dexie/workoutRepo'
import { activeProgramRepo } from '@/data/repositories/dexie/activeProgramRepo'
import { seedRoutines, seedRoutineDays } from '@/data/seed/routines'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import type { Workout } from '@/domain/types'

const DB_NAME = 'GymLabDB'
const SEEDED_ROUTINE = 1 // ppl-volumen
const SEEDED_DAY = 1 // routineId 1, dayIndex 0
const OTHER_ROUTINE_DAY = 11 // routineId 4 (5x5-stronglifts), no pertenece a la 1
const base = { startedAt: '2026-12-10T10:00:00.000Z', finishedAt: null, localDate: '2026-12-10', notes: '' }
const program = { startDate: '2026-12-10', weekdays: [1, 3, 5], createdAt: '2026-12-10T10:00:00.000Z' }

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
}
beforeEach(async () => {
  await reset()
  await db.open()
  await db.table('routines').bulkAdd(seedRoutines)
  await db.table('routineDays').bulkAdd(seedRoutineDays)
})
afterEach(reset)

const copyWithoutIdentity = (workout: Workout): Omit<Workout, 'id' | 'uid'> => {
  const { id, uid, ...draft } = workout
  expect(id).toBeGreaterThan(0)
  expect(uid).toBeTruthy()
  return draft
}

describe('R3-002: campos derivados al copiar un entreno', () => {
  it('una copia del catálogo pasada a entreno libre pierde routineSlug y dayIndex', async () => {
    const originalId = await workoutRepo.create({ ...base, routineId: SEEDED_ROUTINE, routineDayId: SEEDED_DAY })
    const original = await workoutRepo.getById(originalId)
    expect(original).toMatchObject({ routineSlug: 'ppl-volumen', dayIndex: 0 })

    const freeId = await workoutRepo.create({
      ...copyWithoutIdentity(original!),
      routineId: null,
      routineDayId: null,
    })
    const free = await workoutRepo.getById(freeId)
    expect(free).toMatchObject({ routineId: null, routineDayId: null })
    expect(free).not.toHaveProperty('routineSlug')
    expect(free).not.toHaveProperty('dayIndex')
  })

  it('una copia del catálogo pasada a rutina propia pierde routineSlug y dayIndex', async () => {
    const originalId = await workoutRepo.create({ ...base, routineId: SEEDED_ROUTINE, routineDayId: SEEDED_DAY })
    const original = await workoutRepo.getById(originalId)
    expect(original).toMatchObject({ routineSlug: 'ppl-volumen', dayIndex: 0 })

    const customId = await workoutRepo.create({
      ...copyWithoutIdentity(original!),
      routineId: CUSTOM_ID_BASE,
      routineDayId: CUSTOM_ID_BASE + 1,
    })
    const custom = await workoutRepo.getById(customId)
    expect(custom).toMatchObject({ routineId: CUSTOM_ID_BASE, routineDayId: CUSTOM_ID_BASE + 1 })
    expect(custom).not.toHaveProperty('routineSlug')
    expect(custom).not.toHaveProperty('dayIndex')
  })

  it('un día que no pertenece a la rutina no conserva el dayIndex viejo', async () => {
    const originalId = await workoutRepo.create({ ...base, routineId: SEEDED_ROUTINE, routineDayId: SEEDED_DAY })
    const original = await workoutRepo.getById(originalId)
    expect(original).toMatchObject({ routineSlug: 'ppl-volumen', dayIndex: 0 })

    const wrongDayId = await workoutRepo.create({
      ...copyWithoutIdentity(original!),
      routineId: SEEDED_ROUTINE,
      routineDayId: OTHER_ROUTINE_DAY,
    })
    const wrongDay = await workoutRepo.getById(wrongDayId)
    expect(wrongDay).toMatchObject({
      routineId: SEEDED_ROUTINE,
      routineDayId: OTHER_ROUTINE_DAY,
      routineSlug: 'ppl-volumen',
    })
    expect(wrongDay).not.toHaveProperty('dayIndex')
  })

  it('una rutina del catálogo sigue resolviendo routineSlug y dayIndex', async () => {
    const id = await workoutRepo.create({ ...base, routineId: SEEDED_ROUTINE, routineDayId: SEEDED_DAY })
    expect(await workoutRepo.getById(id)).toMatchObject({ routineSlug: 'ppl-volumen', dayIndex: 0 })
  })

  it('en una transacción restringida guarda sin slug ni dayIndex, también sin restos del borrador', async () => {
    let id = 0
    await db.transaction('rw', [db.workouts], async () => {
      id = await workoutRepo.create({
        ...base,
        routineId: SEEDED_ROUTINE,
        routineDayId: SEEDED_DAY,
        routineSlug: 'stale-slug',
        dayIndex: 9,
      })
    })
    const row = await workoutRepo.getById(id)
    expect(row).toMatchObject({ routineId: SEEDED_ROUTINE, routineDayId: SEEDED_DAY })
    expect(row).not.toHaveProperty('routineSlug')
    expect(row).not.toHaveProperty('dayIndex')
  })
})

describe('R3-003: routineSlug al cambiar el programa activo', () => {
  it('cambiar a una rutina propia elimina el routineSlug anterior', async () => {
    await activeProgramRepo.set({ ...program, routineId: SEEDED_ROUTINE })
    const active = await activeProgramRepo.get()
    expect(active).toMatchObject({ routineId: SEEDED_ROUTINE, routineSlug: 'ppl-volumen' })

    const { id, ...draft } = active!
    expect(id).toBe(1)
    await activeProgramRepo.set({ ...draft, routineId: CUSTOM_ID_BASE })
    const switched = await activeProgramRepo.get()
    expect(switched).toMatchObject({ routineId: CUSTOM_ID_BASE })
    expect(switched).not.toHaveProperty('routineSlug')
  })

  it('una rutina del catálogo sigue resolviendo y actualizando el routineSlug', async () => {
    await activeProgramRepo.set({ ...program, routineId: SEEDED_ROUTINE })
    expect((await activeProgramRepo.get())?.routineSlug).toBe('ppl-volumen')

    await activeProgramRepo.set({ ...program, routineId: 4 })
    expect((await activeProgramRepo.get())?.routineSlug).toBe('5x5-stronglifts')
  })

  it('en una transacción restringida guarda sin slug, también sin restos del borrador', async () => {
    await db.transaction('rw', [db.activeProgram], async () => {
      await activeProgramRepo.set({ ...program, routineId: SEEDED_ROUTINE, routineSlug: 'stale-slug' })
    })
    const row = await activeProgramRepo.get()
    expect(row).toMatchObject({ routineId: SEEDED_ROUTINE })
    expect(row).not.toHaveProperty('routineSlug')
  })
})
