// Propósito: achievementCycleStats agrupa volumen y pasos por día, semana y mes con la semana desde el lunes.
// Cubre: define repeatable achievement claim policy
import { describe, expect, it } from 'vitest'
import { weekStartKey } from '@/domain/dates'
import {
  currentRunLength,
  maximalRuns,
  qualifyingMealDates,
  qualifyingWeekStarts,
  stepsByDay,
  stepsByMonth,
  stepsByWeek,
  volumeByWeek,
} from '@/domain/achievementCycleStats'
import type { DailyStepsEntry, MealEntry, Workout, WorkoutSet } from '@/domain/types'

const workout = (id: number, localDate: string): Workout => ({
  id,
  startedAt: `${localDate}T10:00:00.000Z`,
  finishedAt: `${localDate}T11:00:00.000Z`,
  routineId: null,
  routineDayId: null,
  localDate,
  notes: '',
})

const set = (
  id: number,
  workoutId: number,
  weightKg: number,
  reps: number,
  isWarmup = false,
): WorkoutSet => ({
  id,
  workoutId,
  exerciseId: 1,
  setNumber: id,
  weightKg,
  reps,
  completed: true,
  createdAt: `${workoutId === 0 ? '2026-12-01' : '2026-12-01'}T10:00:00.000Z`,
  isWarmup,
})

const step = (id: number, localDate: string, steps: number): DailyStepsEntry => ({
  id,
  localDate,
  steps,
  distanceKm: 1,
  calories: 40,
  source: 'manual',
  syncedAt: `${localDate}T12:00:00.000Z`,
})

const meal = (id: number, localDate: string): MealEntry => ({
  id,
  localDate,
  mealType: 'desayuno',
  items: [],
  createdAt: `${localDate}T08:00:00.000Z`,
})

describe('achievementCycleStats', () => {
  it('uses Monday as the start of the week', () => {
    expect(weekStartKey('2026-12-06')).toBe('2026-11-30')
    expect(weekStartKey('2026-11-30')).toBe('2026-11-30')
  })

  it('sums working-set volume per week and ignores warmups', () => {
    const workouts = [workout(1, '2026-12-01'), workout(2, '2026-12-03')]
    const sets = [
      set(1, 1, 100, 10),
      set(2, 1, 50, 10),
      set(3, 2, 200, 10, true),
    ]

    expect(volumeByWeek(workouts, sets)).toEqual(new Map([['2026-11-30', 1500]]))
  })

  it('groups steps by day, week and month from the persisted localDate', () => {
    const steps = [
      step(1, '2026-12-01', 1_000),
      step(2, '2026-12-03', 2_000),
      step(3, '2026-12-08', 500),
      step(4, '2026-11-30', 100),
    ]

    expect(stepsByDay(steps).get('2026-12-01')).toBe(1_000)
    expect(stepsByWeek(steps).get('2026-11-30')).toBe(3_100)
    expect(stepsByWeek(steps).get('2026-12-07')).toBe(500)
    expect(stepsByMonth(steps).get('2026-12')).toBe(3_500)
    expect(stepsByMonth(steps).get('2026-11')).toBe(100)
  })

  it('returns maximal runs for consecutive dates', () => {
    expect(
      maximalRuns(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21'], 7),
    ).toEqual([{ start: '2026-11-30', end: '2026-12-21', length: 4 }])

    expect(maximalRuns(['2026-11-30', '2026-12-14', '2026-12-21'], 7)).toEqual([
      { start: '2026-11-30', end: '2026-11-30', length: 1 },
      { start: '2026-12-14', end: '2026-12-21', length: 2 },
    ])
  })

  it('returns the run that is still current and zero when it is stale', () => {
    const dates = ['2026-12-14', '2026-12-21']

    expect(currentRunLength(dates, 7, '2026-12-21')).toBe(2)
    expect(currentRunLength(dates, 7, '2026-12-28')).toBe(2)
    expect(currentRunLength(dates, 7, '2026-12-29')).toBe(2)
    expect(currentRunLength(dates, 7, '2027-01-04')).toBe(0)
  })

  it('returns unique sorted qualifying weeks and meal dates', () => {
    expect(
      qualifyingWeekStarts([
        workout(1, '2026-12-01'),
        workout(2, '2026-12-03'),
        workout(3, '2026-12-08'),
      ]),
    ).toEqual(['2026-11-30', '2026-12-07'])

    expect(
      qualifyingMealDates([meal(1, '2026-11-02'), meal(2, '2026-11-02'), meal(3, '2026-11-03')]),
    ).toEqual(['2026-11-02', '2026-11-03'])
  })
})
