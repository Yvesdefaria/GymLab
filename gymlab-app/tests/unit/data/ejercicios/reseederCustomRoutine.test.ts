// Propósito: El upgrade de seed preserva ejercicios custom Y el árbol de rutinas custom.
// Cubre: F115
// F115: el upgrade de seed preserva ejercicios custom Y el árbol de rutinas custom.
// `updatedAt` se re-sella por el hook de sync (comportamiento previo a F115); se ignora.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { ensureSeeded } from '@/data/seed/reseeder'
import type { Exercise, Routine, RoutineDay, RoutineItem } from '@/domain/types'

const DB_NAME = 'GymLabDB'
const customExercise: Exercise = {
  id: 999_999,
  slug: 'user-ex',
  name: 'User ex',
  muscleGroup: 'pierna',
  equipment: ['otro'],
  instructions: 'x',
  imageUrls: [],
  category: 'strength',
}
const customRoutine: Routine = {
  id: 10000,
  slug: 'mi-rutina',
  title: 'Mi rutina',
  objective: 'volumen',
  level: 'principiante',
  description: 'x',
  daysCount: 1,
  isCustom: true,
}
const customDay: RoutineDay = { id: 10000, routineId: 10000, dayIndex: 0, name: 'Dia 1' }
const customItem: RoutineItem = {
  id: 10000,
  routineDayId: 10000,
  exerciseId: 1147,
  targetSets: 3,
  targetReps: 10,
  restSec: 90,
  order: 0,
}

const withoutSyncMetadata = (row: object | undefined) => {
  const copy = { ...(row ?? {}) } as Record<string, unknown>
  delete copy.updatedAt
  delete copy.uid
  return copy
}

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
})

afterEach(async () => {
  vi.unstubAllGlobals()
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
})

describe('F115 reseed preserva datos custom', () => {
  it('conserva ejercicio y rutina custom y aplica el mapeo nuevo', async () => {
    await db.open()
    await db.exercises.add(customExercise)
    await db.routines.add(customRoutine)
    await db.routineDays.add(customDay)
    await db.routineItems.add(customItem)
    await db.meta.put({ key: 'seedVersion', value: '30' })

    await ensureSeeded()

    expect(await db.exercises.get(999_999)).toEqual(customExercise)
    expect(withoutSyncMetadata(await db.routines.get(10000))).toEqual(withoutSyncMetadata(customRoutine))
    expect(withoutSyncMetadata(await db.routineDays.get(10000))).toEqual(withoutSyncMetadata(customDay))
    expect(withoutSyncMetadata(await db.routineItems.get(10000))).toEqual(withoutSyncMetadata(customItem))
    expect((await db.exercises.get(1147))?.equipment).toEqual(['fitball'])
    expect((await db.exercises.get(1002))?.equipment).toEqual(['otro'])
  })
})
