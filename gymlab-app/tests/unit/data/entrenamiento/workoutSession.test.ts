// Propósito: Mapeo de la nota de sesión al guardar (F98.1): el snapshot opcional `notes` debe llegar a la cabecera del workout sin quedar hardcodeado a ''.
// Cubre: F98.1
// Mapeo de la nota de sesión al guardar (F98.1): el snapshot opcional `notes`
// debe llegar a la cabecera del workout sin quedar hardcodeado a ''.
// Se mockean los repositorios Dexie y el acceso a la tabla de series para aislar
// la orquestación de saveWorkoutSession (sin IndexedDB real en node).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(async (_payload: Record<string, unknown>) => 42),
  upsert: vi.fn(async () => undefined),
  getByIds: vi.fn(async () => [
    { id: 1, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
  ]),
}))

vi.mock('@/data/repositories/facades/workouts', () => ({
  workoutRepo: { create: mocks.create },
  prRepo: { upsert: mocks.upsert },
}))
vi.mock('@/data/repositories/facades/catalog', () => ({
  exerciseRepo: { getByIds: mocks.getByIds },
}))

vi.mock('@/data/repositories/dexie/db', () => ({
  db: {
    workouts: {},
    workoutSets: { bulkAdd: vi.fn(async () => undefined) },
    prs: {},
    routines: {},
    routineDays: {},
    transaction: vi.fn(async (_mode: string, _tables: unknown, scope: () => Promise<unknown>) => scope()),
  },
}))

vi.mock('@/data/repositories/dexie/base', () => ({
  nextId: vi.fn(async () => 1),
}))

import type { WorkoutSessionSnapshot } from '@/data/workoutSession'
import type { ActiveExercise } from '@/store/activeWorkoutStore'

const { saveWorkoutSession } = await import('@/data/workoutSession')

const exercises = (): ActiveExercise[] => [
  {
    exerciseId: 1,
    exerciseName: 'Press banca',
    sets: [
      {
        id: 'set-1',
        exerciseId: 1,
        exerciseName: 'Press banca',
        setNumber: 1,
        weightKg: 50,
        reps: 5,
        completed: true,
      },
    ],
  },
]

// Snapshot base sin nota; la nota solo se añade cuando el test la declara.
const snapshot = (notes?: string): WorkoutSessionSnapshot => ({
  exercises: exercises(),
  startedAt: '2026-09-14T10:00:00.000Z',
  routineId: null,
  routineDayId: null,
  ...(notes === undefined ? {} : { notes }),
})

describe('saveWorkoutSession — nota de sesión (F98.1)', () => {
  beforeEach(() => {
    mocks.create.mockClear()
    mocks.upsert.mockClear()
    mocks.create.mockResolvedValue(42)
  })

  it('persiste la nota no vacía en la cabecera del workout', async () => {
    await saveWorkoutSession(snapshot('Trabajé hasta fallo en press'), [])
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ notes: 'Trabajé hasta fallo en press' })
    )
  })

  it('sin nota guarda cadena vacía, sin placeholder', async () => {
    await saveWorkoutSession(snapshot(), [])
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ notes: '' }))
  })
})

describe('saveWorkoutSession — estiramientos fuera del snapshot (F157.6)', () => {
  beforeEach(() => {
    mocks.create.mockClear()
    mocks.upsert.mockClear()
    mocks.create.mockResolvedValue(42)
  })

  it('no congela músculos para estiramientos/SMR', async () => {
    mocks.getByIds.mockResolvedValueOnce([
      { id: 1, slug: 'chest-stretch', name: 'Estiramiento de pecho', muscleGroup: 'pecho', equipment: ['otro'], instructions: '' },
    ])
    const stretch = exercises()
    stretch[0].exerciseName = 'Estiramiento de pecho'
    await saveWorkoutSession({ ...snapshot(), exercises: stretch }, [])
    expect(mocks.create).toHaveBeenCalledWith(
      expect.not.objectContaining({ muscleSnapshot: expect.anything() }),
    )
  })
})

describe('saveWorkoutSession — plan congelado (F155.3)', () => {
  beforeEach(() => {
    mocks.create.mockClear()
    mocks.upsert.mockClear()
    mocks.create.mockResolvedValue(42)
  })

  it('congela series y reps objetivo de la sesión', async () => {
    const withPlan = exercises()
    withPlan[0].targetSets = 3
    withPlan[0].targetReps = 8
    await saveWorkoutSession({ ...snapshot(), exercises: withPlan }, [])
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ planSnapshot: { 1: { sets: 3, reps: 8 } } }),
    )
  })

  it('sin targets no escribe planSnapshot', async () => {
    await saveWorkoutSession(snapshot(), [])
    const payload = mocks.create.mock.calls.at(-1)?.[0] as Record<string, unknown>
    expect(payload).not.toHaveProperty('planSnapshot')
  })
})

describe('saveWorkoutSession — reparto muscular congelado (F152.5)', () => {  beforeEach(() => {
    mocks.create.mockClear()
    mocks.upsert.mockClear()
    mocks.getByIds.mockClear()
    mocks.create.mockResolvedValue(42)
  })

  it('congela los pesos por músculo de los ejercicios del entreno', async () => {
    await saveWorkoutSession(snapshot(), [])
    expect(mocks.getByIds).toHaveBeenCalledWith([1])
    // id 1 está en la semilla: primario 1.0 y secundarios 0.4.
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        muscleSnapshot: { 1: { chest: 1, deltoids: 0.4, triceps: 0.4 } },
      }),
    )
  })

  it('sin catálogo no escribe snapshot vacío', async () => {
    mocks.getByIds.mockResolvedValueOnce([])
    await saveWorkoutSession(snapshot(), [])
    const payload = mocks.create.mock.calls.at(-1)?.[0] as Record<string, unknown>
    expect(payload).not.toHaveProperty('muscleSnapshot')
  })
})
