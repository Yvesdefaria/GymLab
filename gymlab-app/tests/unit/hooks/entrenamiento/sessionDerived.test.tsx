// @vitest-environment jsdom
// Propósito: useSessionDerived conserva las derivaciones de la sesión con datos vacíos y parciales (07c H9).
// Cubre: Fase 160 · T3 (S2, 07c H9) · Ejecutar: npm test
import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSessionDerived } from '@/hooks/activeSession/useSessionDerived'
import { DEFAULT_BAR_KG } from '@/domain/calculators/plates'
import { parseWeightToKg } from '@/domain/settings'
import { calcRestRecommendation } from '@/domain/restRecommendation'
import { mapToRestCategory, mapToTrainingGoal } from '@/domain/restCategoryMapper'
import { restAdviceMinutes } from '@/domain/restAdvice'
import type { ActiveExercise, ActiveSet } from '@/domain/activeSession'
import type { Exercise, Objective, PRRecord, WorkoutSet } from '@/domain/types'

const EMPTY_INPUT = {
  exercises: [] as ActiveExercise[],
  setsByExercise: new Map<number, WorkoutSet[]>(),
  prMap: new Map<number, PRRecord>(),
  prMaxWeight: new Map<number, number>(),
  catalogExercises: [] as Exercise[],
  notesMap: new Map<number, string>(),
  routineObjective: undefined as Objective | undefined,
  loadProgressionPct: 2.5,
}

const CATALOG: Exercise[] = [
  {
    id: 1,
    slug: 'press-banca',
    name: 'Press banca',
    muscleGroup: 'pecho',
    equipment: ['barra'],
    instructions: '',
  },
  {
    id: 2,
    slug: 'curl-mancuernas',
    name: 'Curl mancuernas',
    muscleGroup: 'biceps',
    equipment: ['mancuernas'],
    instructions: '',
  },
]

const SETS: ActiveSet[] = [
  { id: 'a1', exerciseId: 1, exerciseName: 'Press banca', setNumber: 1, weightKg: 100, reps: 8, completed: true, rpe: 8, rir: 2 },
  { id: 'a2', exerciseId: 1, exerciseName: 'Press banca', setNumber: 2, weightKg: 100, reps: 8, completed: false },
  { id: 'a3', exerciseId: 1, exerciseName: 'Press banca', setNumber: 3, weightKg: 100, reps: 8, completed: false },
  { id: 'b1', exerciseId: 2, exerciseName: 'Curl mancuernas', setNumber: 1, weightKg: 15, reps: 12, completed: false },
]

const EXERCISES: ActiveExercise[] = [
  { exerciseId: 1, exerciseName: 'Press banca', sets: [SETS[0], SETS[1], SETS[2]] },
  { exerciseId: 2, exerciseName: 'Curl mancuernas', sets: [SETS[3]] },
]

const DAY_MS = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString()

const historySet = (id: number, workoutId: number, daysAgo: number, reps: number): WorkoutSet => ({
  id,
  workoutId,
  exerciseId: 1,
  setNumber: 1,
  weightKg: 100,
  reps,
  completed: true,
  createdAt: ago(daysAgo),
})

const HISTORY: WorkoutSet[] = [
  historySet(1, 1, 15, 5),
  historySet(2, 2, 10, 7),
  historySet(3, 3, 5, 8),
]

const PR: PRRecord = {
  exerciseId: 1,
  weightKg: 120,
  reps: 5,
  date: '2026-01-01',
  estimated1RM: 140,
}

const PARTIAL_INPUT = {
  exercises: EXERCISES,
  setsByExercise: new Map([[1, HISTORY]]),
  prMap: new Map([[1, PR]]),
  prMaxWeight: new Map([[1, 200]]),
  catalogExercises: CATALOG,
  notesMap: new Map([[1, 'Codo alto']]),
  routineObjective: 'general' as Objective,
  loadProgressionPct: 5,
}

describe('useSessionDerived con datos vacíos', () => {
  it('no inventa derivaciones ni recomendaciones', () => {
    const { result } = renderHook(() => useSessionDerived(EMPTY_INPUT))
    expect(result.current.categoryFor(1)).toBeUndefined()
    expect(result.current.slugFor(1)).toBeUndefined()
    expect(result.current.barKgFor(1)).toBeNull()
    expect(result.current.noteFor(1)).toBeUndefined()
    expect(result.current.totalVolume).toBe(0)
    expect(result.current.bodyweightReps).toBe(0)
    expect(result.current.completedSets).toBe(0)
    expect(result.current.totalSets).toBe(0)
    expect(result.current.pct).toBe(0)
    expect(result.current.suggestionSets).toEqual([])
    expect(result.current.dayProposalByExercise).toEqual({})
    expect(result.current.knownE1RM).toEqual({})
    expect(result.current.activeSetsInput).toEqual([])
    expect(result.current.restMinutesByExercise).toEqual({})
  })
})

describe('useSessionDerived con datos parciales', () => {
  it('resuelve catálogo, notas y barra por ejercicio', () => {
    const { result } = renderHook(() => useSessionDerived(PARTIAL_INPUT))
    expect(result.current.categoryFor(1)).toBe('strength')
    expect(result.current.categoryFor(2)).toBe('strength')
    expect(result.current.categoryFor(99)).toBeUndefined()
    expect(result.current.slugFor(2)).toBe('curl-mancuernas')
    expect(result.current.barKgFor(1)).toBe(DEFAULT_BAR_KG)
    expect(result.current.barKgFor(2)).toBeNull()
    expect(result.current.barKgFor(99)).toBeNull()
    expect(result.current.noteFor(1)).toBe('Codo alto')
    expect(result.current.noteFor(2)).toBeUndefined()
  })

  it('deriva estadísticas, sugerencias y entradas del motor F63', () => {
    const { result } = renderHook(() => useSessionDerived(PARTIAL_INPUT))
    expect(result.current.totalVolume).toBe(800)
    expect(result.current.bodyweightReps).toBe(0)
    expect(result.current.completedSets).toBe(1)
    expect(result.current.totalSets).toBe(4)
    expect(result.current.pct).toBe(25)
    expect(result.current.suggestionSets).toMatchObject([
      { exerciseId: 1, weightKg: 100, reps: 8, rpe: 8, rir: 2, setNumber: 1, completed: true },
    ])
    expect(result.current.knownE1RM).toEqual({ 1: 140 })
    expect(result.current.activeSetsInput).toEqual([
      { exerciseId: 1, weightKg: 100, isWarmup: undefined, completed: true, setNumber: 1 },
      { exerciseId: 1, weightKg: 100, isWarmup: undefined, completed: false, setNumber: 2 },
      { exerciseId: 1, weightKg: 100, isWarmup: undefined, completed: false, setNumber: 3 },
      { exerciseId: 2, weightKg: 15, isWarmup: undefined, completed: false, setNumber: 1 },
    ])
  })

  it('en libras la barra por ejercicio es de 45 lb', () => {
    const { result } = renderHook(() => useSessionDerived({ ...PARTIAL_INPUT, units: 'lb' }))
    expect(result.current.barKgFor(1)).toBeCloseTo(parseWeightToKg(45, 'lb'), 10)
    expect(result.current.barKgFor(2)).toBeNull()
  })

  it('propone la escalada del día con el paso de progresión y las series pendientes', () => {
    const { result } = renderHook(() => useSessionDerived(PARTIAL_INPUT))
    expect(result.current.dayProposalByExercise).toEqual({
      1: { kind: 'escalada', weightsKg: [100, 105], capped: false },
    })
  })

  it('recomienda descanso desde el último set completado y el objetivo de la rutina', () => {
    const { result, rerender } = renderHook(
      ({ objective }: { objective: Objective }) =>
        useSessionDerived({ ...PARTIAL_INPUT, routineObjective: objective }),
      { initialProps: { objective: 'general' as Objective } },
    )
    const expectedGeneral = restAdviceMinutes(
      calcRestRecommendation(
        mapToRestCategory('pecho', 'Press banca'),
        mapToTrainingGoal('general'),
        8,
        2,
      ).recommendedSeconds,
    )
    expect(result.current.restMinutesByExercise).toEqual({ 1: expectedGeneral })

    rerender({ objective: 'fuerza' })
    const expectedStrength = restAdviceMinutes(
      calcRestRecommendation(
        mapToRestCategory('pecho', 'Press banca'),
        mapToTrainingGoal('fuerza'),
        8,
        2,
      ).recommendedSeconds,
    )
    expect(result.current.restMinutesByExercise).toEqual({ 1: expectedStrength })
    expect(expectedStrength).not.toBe(expectedGeneral)
  })
})
