// Propósito: saveWorkoutSession escribe workout, series y PRs en una única transacción: si falla la inserción de las series no queda workout ni PRs, y el camino feliz no cambia.
// Cubre: Fase 160 T2 (S5)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { saveWorkoutSession, type WorkoutSessionSnapshot } from '@/data/workoutSession'

const DB_NAME = 'GymLabDB'

const snapshot = (): WorkoutSessionSnapshot => ({
  exercises: [
    {
      exerciseId: 1,
      exerciseName: 'Press banca',
      sets: [
        { id: 'set-1', exerciseId: 1, exerciseName: 'Press banca', setNumber: 1, weightKg: 80, reps: 5, completed: true },
        { id: 'set-2', exerciseId: 1, exerciseName: 'Press banca', setNumber: 2, weightKg: 82.5, reps: 5, completed: true },
      ],
    },
  ],
  startedAt: null,
  routineId: null,
  routineDayId: null,
})

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
}

beforeEach(async () => {
  await reset()
  await db.open()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await reset()
})

describe('saveWorkoutSession — atomicidad (D6)', () => {
  it('si falla el bulkAdd de series no deja workout ni PRs ni cambia contadores', async () => {
    const before = {
      workouts: await db.workouts.count(),
      workoutSets: await db.workoutSets.count(),
      prs: await db.prs.count(),
    }
    vi.spyOn(db.workoutSets, 'bulkAdd').mockRejectedValueOnce(new Error('falla bulkAdd'))

    await expect(saveWorkoutSession(snapshot(), [])).rejects.toThrow('falla bulkAdd')

    expect(await db.workouts.count()).toBe(before.workouts)
    expect(await db.workoutSets.count()).toBe(before.workoutSets)
    expect(await db.prs.count()).toBe(before.prs)
    expect(await db.workouts.toArray()).toEqual([])
    expect(await db.workoutSets.toArray()).toEqual([])
    expect(await db.prs.toArray()).toEqual([])
  })

  it('camino feliz: guarda workout, series y PR en una transacción y devuelve el resumen', async () => {
    const result = await saveWorkoutSession(snapshot(), [])

    expect(result).toMatchObject({
      totalVolume: 812.5,
      bodyweightReps: 0,
      exerciseCount: 1,
      completedSets: 2,
      totalSets: 2,
      prCount: 1,
      skippedSets: 0,
      durationMin: 0,
    })
    expect(await db.workouts.count()).toBe(1)
    expect(await db.workoutSets.count()).toBe(2)
    const prs = await db.prs.toArray()
    expect(prs).toHaveLength(1)
    expect(prs[0]).toMatchObject({ exerciseId: 1, reps: 5, weightKg: 82.5 })
    expect((await db.workoutSets.toArray()).every((s) => s.workoutId === result.workoutId)).toBe(true)
  })

  it('conserva routineSlug y dayIndex de una rutina del catálogo al escribir en la transacción', async () => {
    await db.routines.add({ id: 1, slug: 'full-body', title: 'Full body', isCustom: false } as never)
    await db.routineDays.add({ id: 11, routineId: 1, dayIndex: 1, name: 'B' } as never)

    const result = await saveWorkoutSession(
      { ...snapshot(), routineId: 1, routineDayId: 11 },
      [],
    )

    expect(await db.workouts.get(result.workoutId)).toMatchObject({
      routineId: 1,
      routineDayId: 11,
      routineSlug: 'full-body',
      dayIndex: 1,
    })
  })
})
