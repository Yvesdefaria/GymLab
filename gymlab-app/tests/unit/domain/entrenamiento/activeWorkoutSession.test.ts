// Propósito: Caracterización de las acciones de sesión antes de partir el store.
// Cubre: F144.7
// F144.7 — caracterización de las acciones de sesión antes de partir el store.
// Cubre loadRoutineDay, ejercicios, series, calentamiento, undo y reset.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveSet } from '@/store/activeWorkoutStore'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value)
  },
  removeItem: (key: string) => {
    memory.delete(key)
  },
  clear: () => {
    memory.clear()
  },
})

const feedback = vi.hoisted(() => ({ bell: vi.fn() }))
const telemetry = vi.hoisted(() => ({ track: vi.fn() }))
vi.mock('@/lib/feedback', () => ({ playBoxingBellSound: feedback.bell }))
vi.mock('@/lib/telemetry', () => ({ track: telemetry.track }))

const { useActiveWorkoutStore } = await import('@/store/activeWorkoutStore')

const makeSet = (overrides: Partial<ActiveSet> = {}): ActiveSet => ({
  id: 'set-1',
  exerciseId: 1,
  exerciseName: 'Sentadilla',
  setNumber: 1,
  weightKg: 20,
  reps: 10,
  completed: false,
  ...overrides,
})

describe('activeWorkoutStore — acciones de sesión (F144.7)', () => {
  beforeEach(() => {
    memory.clear()
    feedback.bell.mockClear()
    telemetry.track.mockClear()
    useActiveWorkoutStore.getState().reset()
  })

  it('loadRoutineDay arma la sesión con las series dadas y el restSec de la rutina', () => {
    const sets = [makeSet()]
    useActiveWorkoutStore.getState().loadRoutineDay(
      [{ exerciseId: 1, exerciseName: 'Sentadilla', restSec: 120, sets }],
      7,
      3,
    )
    const state = useActiveWorkoutStore.getState()
    expect(state.routineId).toBe(7)
    expect(state.routineDayId).toBe(3)
    expect(state.routineRestSec).toBe(120)
    expect(state.restSeconds).toBe(120)
    expect(state.startedAt).not.toBeNull()
    expect(state.exercises).toHaveLength(1)
    expect(state.exercises[0].sets).toEqual(sets)
    expect(feedback.bell).toHaveBeenCalledTimes(1)
    expect(telemetry.track).toHaveBeenCalledWith('workout_started', { source: 'routine', routineId: 7 })
  })

  it('addExercise deduplica y arranca el cronómetro sólo en la primera alta', () => {
    const store = useActiveWorkoutStore.getState()
    store.addExercise(1, 'Sentadilla')
    store.addExercise(1, 'Sentadilla')
    store.addExercise(2, 'Remo')
    const state = useActiveWorkoutStore.getState()
    expect(state.exercises).toHaveLength(2)
    expect(state.startedAt).not.toBeNull()
    expect(feedback.bell).toHaveBeenCalledTimes(1)
  })

  it('addSet hereda peso/reps de la última y removeSet elimina el ejercicio vacío', () => {
    useActiveWorkoutStore.getState().loadRoutineDay(
      [{ exerciseId: 1, exerciseName: 'Sentadilla', sets: [makeSet({ weightKg: 40, reps: 8 })] }],
      1,
      1,
    )
    const store = useActiveWorkoutStore.getState()
    store.addSet(1)
    let state = useActiveWorkoutStore.getState()
    expect(state.exercises[0].sets).toHaveLength(2)
    expect(state.exercises[0].sets[1]).toMatchObject({ weightKg: 40, reps: 8, setNumber: 2, completed: false })

    const lastId = state.exercises[0].sets[1].id
    store.removeSet(1, lastId)
    state = useActiveWorkoutStore.getState()
    expect(state.exercises[0].sets).toHaveLength(1)

    const firstId = state.exercises[0].sets[0].id
    store.removeSet(1, firstId)
    expect(useActiveWorkoutStore.getState().exercises).toHaveLength(0)
  })

  it('updateSet y completeExercise actualizan la serie y el ejercicio', () => {
    useActiveWorkoutStore.getState().loadRoutineDay(
      [{ exerciseId: 1, exerciseName: 'Sentadilla', sets: [makeSet()] }],
      1,
      1,
    )
    const store = useActiveWorkoutStore.getState()
    store.updateSet(1, 'set-1', { weightKg: 60, completed: true })
    expect(useActiveWorkoutStore.getState().exercises[0].sets[0]).toMatchObject({ weightKg: 60, completed: true })

    store.completeExercise(1)
    expect(useActiveWorkoutStore.getState().exercises[0].sets.every((s) => s.completed)).toBe(true)
  })

  it('addWarmupSet inserta al inicio y renumera las series', () => {
    useActiveWorkoutStore.getState().loadRoutineDay(
      [{ exerciseId: 1, exerciseName: 'Sentadilla', sets: [makeSet()] }],
      1,
      1,
    )
    useActiveWorkoutStore.getState().addWarmupSet(1, 10)
    const sets = useActiveWorkoutStore.getState().exercises[0].sets
    expect(sets).toHaveLength(2)
    expect(sets[0]).toMatchObject({ isWarmup: true, weightKg: 10, setNumber: 1 })
    expect(sets[1].setNumber).toBe(2)
  })

  it('pushUndo guarda un snapshot y undo lo restaura; run se ejecuta en su lugar', () => {
    useActiveWorkoutStore.getState().loadRoutineDay(
      [{ exerciseId: 1, exerciseName: 'Sentadilla', sets: [makeSet()] }],
      1,
      1,
    )
    const store = useActiveWorkoutStore.getState()
    store.pushUndo('alta')
    store.addExercise(2, 'Remo')
    expect(useActiveWorkoutStore.getState().exercises).toHaveLength(2)

    expect(store.undo()).toBe(true)
    expect(useActiveWorkoutStore.getState().exercises).toHaveLength(1)

    const run = vi.fn()
    store.pushUndo('fuera', { run })
    expect(store.undo()).toBe(true)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('reset deja la sesión limpia', () => {
    useActiveWorkoutStore.getState().loadRoutineDay(
      [{ exerciseId: 1, exerciseName: 'Sentadilla', sets: [makeSet()] }],
      1,
      1,
    )
    useActiveWorkoutStore.getState().reset()
    const state = useActiveWorkoutStore.getState()
    expect(state.workoutId).toBeNull()
    expect(state.startedAt).toBeNull()
    expect(state.exercises).toEqual([])
    expect(state.undoStack).toEqual([])
    expect(state.isResting).toBe(false)
  })
})
