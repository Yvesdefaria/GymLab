import { describe, expect, it } from 'vitest'
import {
  currentCycleProgress,
  cycleProgressForAll,
  evaluateClaimCandidates,
  REPEAT_POLICIES,
  type ClaimEvaluationFacts,
} from '@/domain/achievementClaims'
import type { AchievementStats } from '@/domain/achievementProgress'
import type { DailyStepsEntry, MealEntry, Workout, WorkoutSet } from '@/domain/types'

const emptyStats = (overrides: Partial<AchievementStats> = {}): AchievementStats => ({
  workoutCount: 0,
  completedSetCount: 0,
  prCount: 0,
  longestStreak: 0,
  maxWeeklyVolume: 0,
  longestConsistentWeekRun: 0,
  cardioSetCount: 0,
  uniqueExerciseCount: 0,
  maxPrDeltaKg: 0,
  daysSinceFirstWorkout: 0,
  guideCount: 0,
  completedGuidesCount: 0,
  completedChallengeCount: 0,
  stepsTotal: 0,
  stepsMaxDay: 0,
  steps10kRun: 0,
  steps7dWindow: 0,
  stepsMonth: 0,
  mealsRegisteredCount: 0,
  consecutiveMealDays: 0,
  maxDailyProteinG: 0,
  mealDaysDistinct: 0,
  bodyWeightCount: 0,
  progressPhotoCount: 0,
  longestDailyWorkoutRun: 0,
  longestSessionMin: 0,
  cardioTotalSeconds: 0,
  stepsDistanceKm: 0,
  ...overrides,
})

const workout = (id: number, localDate: string): Workout => ({
  id,
  startedAt: `${localDate}T10:00:00.000Z`,
  finishedAt: `${localDate}T11:00:00.000Z`,
  routineId: null,
  routineDayId: null,
  localDate,
  notes: '',
})

const set = (id: number, workoutId: number, weightKg: number, reps: number): WorkoutSet => ({
  id,
  workoutId,
  exerciseId: 1,
  setNumber: id,
  weightKg,
  reps,
  completed: true,
  createdAt: `${workoutId === 1 ? '2026-12-01' : '2026-12-02'}T10:00:00.000Z`,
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

const facts = (overrides: Partial<ClaimEvaluationFacts> = {}): ClaimEvaluationFacts => ({
  workouts: [],
  completedSets: [],
  stepDays: [],
  meals: [],
  stats: emptyStats(),
  activationLocalDate: '2026-11-01',
  todayLocalDate: '2026-12-31',
  ...overrides,
})

const ids = (candidates: ReturnType<typeof evaluateClaimCandidates>) =>
  candidates.map((candidate) => candidate.claimKey)

describe('repeatable achievement claim policy', () => {
  it('declares only the approved repeatable pilot', () => {
    expect(Object.keys(REPEAT_POLICIES).sort()).toEqual(
      [
        'consistencia-4s',
        'diez-mil-dia',
        'doscientos-mil-mes',
        'nutricion-semana',
        'volumen-semanal',
      ].sort(),
    )
  })

  it('creates one daily claim per local day even with duplicate rows', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        stepDays: [step(1, '2026-12-06', 10_000), step(2, '2026-12-06', 10_000)],
        activationLocalDate: '2026-12-05',
        todayLocalDate: '2026-12-07',
      }),
    )

    expect(ids(candidates)).toEqual(['diez-mil-dia:day:2026-12-06'])
    expect(candidates[0]?.cycleKey).toBe('day:2026-12-06')
    expect(candidates[0]?.criteriaVersion).toBe('1')
  })

  it('creates one weekly volume claim for the eligible week', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        workouts: [workout(1, '2026-12-01'), workout(2, '2026-12-03')],
        completedSets: [set(1, 1, 600, 10), set(2, 2, 400, 10)],
        activationLocalDate: '2026-11-23',
        todayLocalDate: '2026-12-03',
      }),
    )

    expect(ids(candidates)).toEqual(['volumen-semanal:week:2026-11-30'])
    expect(candidates[0]?.earnedLocalDate).toBe('2026-12-03')
  })

  it('creates one monthly steps claim for the eligible month', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        stepDays: [
          step(1, '2026-11-10', 100_000),
          step(2, '2026-11-20', 100_000),
        ],
        activationLocalDate: '2026-10-15',
        todayLocalDate: '2026-11-30',
      }),
    )

    // Los mismos días también cumplen la meta diaria: el mes se cobra aparte.
    expect(ids(candidates)).toContain('doscientos-mil-mes:month:2026-11')
  })

  it('creates one consistency claim per non-overlapping four-week block', () => {
    const fourWeeks = [
      workout(1, '2026-11-02'),
      workout(2, '2026-11-09'),
      workout(3, '2026-11-16'),
      workout(4, '2026-11-23'),
    ]
    const candidates = evaluateClaimCandidates(
      facts({
        workouts: fourWeeks,
        activationLocalDate: '2026-11-01',
        todayLocalDate: '2026-11-30',
      }),
    )

    expect(ids(candidates)).toEqual(['consistencia-4s:run:week:2026-11-02:1'])
    expect(candidates[0]?.earnedLocalDate).toBe('2026-11-29')

    const eightWeeks = [
      ...fourWeeks,
      workout(5, '2026-11-30'),
      workout(6, '2026-12-07'),
      workout(7, '2026-12-14'),
      workout(8, '2026-12-21'),
    ]
    const eightCandidates = evaluateClaimCandidates(
      facts({
        workouts: eightWeeks,
        activationLocalDate: '2026-11-01',
        todayLocalDate: '2026-12-31',
      }),
    )

    expect(ids(eightCandidates)).toEqual([
      'consistencia-4s:run:week:2026-11-02:1',
      'consistencia-4s:run:week:2026-11-02:2',
    ])
  })

  it('creates one meal-logging claim per non-overlapping seven-day block', () => {
    const week = Array.from({ length: 7 }, (_, i) => meal(i + 1, `2026-11-${String(i + 2).padStart(2, '0')}`))
    const candidates = evaluateClaimCandidates(
      facts({
        meals: week,
        activationLocalDate: '2026-11-01',
        todayLocalDate: '2026-11-10',
      }),
    )

    expect(ids(candidates)).toEqual(['nutricion-semana:run:day:2026-11-02:1'])
    expect(candidates[0]?.earnedLocalDate).toBe('2026-11-08')

    const twoWeeks = Array.from({ length: 14 }, (_, i) =>
      meal(i + 1, `2026-11-${String(i + 1).padStart(2, '0')}`),
    )
    const twoCandidates = evaluateClaimCandidates(
      facts({
        meals: twoWeeks,
        activationLocalDate: '2026-10-31',
        todayLocalDate: '2026-11-20',
      }),
    )

    expect(ids(twoCandidates)).toEqual([
      'nutricion-semana:run:day:2026-11-01:1',
      'nutricion-semana:run:day:2026-11-01:2',
    ])
  })

  it('does not grant pre-activation periods or runs', () => {
    const preActivationDay = evaluateClaimCandidates(
      facts({
        stepDays: [step(1, '2026-12-06', 10_000)],
        activationLocalDate: '2026-12-06',
        todayLocalDate: '2026-12-07',
      }),
    )
    expect(ids(preActivationDay)).not.toContain('diez-mil-dia:day:2026-12-06')

    const preActivationRun = evaluateClaimCandidates(
      facts({
        workouts: [
          workout(1, '2026-10-26'),
          workout(2, '2026-11-02'),
          workout(3, '2026-11-09'),
          workout(4, '2026-11-16'),
        ],
        activationLocalDate: '2026-11-01',
        todayLocalDate: '2026-11-30',
      }),
    )
    expect(preActivationRun.some((candidate) => candidate.achievementId === 'consistencia-4s')).toBe(
      false,
    )
  })

  it('creates one once claim for a completed one-time achievement', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        stats: emptyStats({ workoutCount: 1 }),
        todayLocalDate: '2026-12-06',
      }),
    )

    expect(ids(candidates)).toContain('inaugural:once')
    expect(candidates.find((candidate) => candidate.achievementId === 'inaugural')?.cycleKey).toBe(
      'once',
    )
  })

  it('never turns a repeatable into a once claim from historical maxima', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        stats: emptyStats({ stepsMaxDay: 100_000, stepsMonth: 500_000 }),
      }),
    )

    expect(candidates.some((candidate) => candidate.claimKey.endsWith(':once') && candidate.achievementId.startsWith('diez-mil-dia'))).toBe(false)
    expect(candidates.some((candidate) => candidate.achievementId === 'doscientos-mil-mes')).toBe(false)
  })

  it('reports current-cycle progress instead of historical maxima', () => {
    const weekly = currentCycleProgress(
      'volumen-semanal',
      facts({
        workouts: [workout(1, '2026-12-29'), workout(2, '2026-12-30')],
        completedSets: [set(1, 1, 600, 10), set(2, 2, 400, 10)],
        todayLocalDate: '2026-12-30',
      }),
    )
    expect(weekly).toEqual({
      unit: 'week',
      current: 10_000,
      target: 10_000,
      labelKey: 'achievements.cycle.week',
    })

    const daily = currentCycleProgress(
      'diez-mil-dia',
      facts({ stepDays: [step(1, '2026-12-30', 7_500)], todayLocalDate: '2026-12-30' }),
    )
    expect(daily).toEqual({
      unit: 'day',
      current: 7_500,
      target: 10_000,
      labelKey: 'achievements.cycle.day',
    })

    const monthly = currentCycleProgress(
      'doscientos-mil-mes',
      facts({ stepDays: [step(1, '2026-12-10', 150_000)], todayLocalDate: '2026-12-10' }),
    )
    expect(monthly).toEqual({
      unit: 'month',
      current: 150_000,
      target: 200_000,
      labelKey: 'achievements.cycle.month',
    })
  })

  it('reports the remainder of the current run block', () => {
    const fiveWeeks = Array.from({ length: 5 }, (_, i) =>
      workout(i + 1, `2026-11-${String(2 + i * 7).padStart(2, '0')}`),
    )
    expect(
      currentCycleProgress(
        'consistencia-4s',
        facts({ workouts: fiveWeeks, todayLocalDate: '2026-12-01' }),
      ),
    ).toEqual({ unit: 'run', current: 1, target: 4, labelKey: 'achievements.cycle.week' })

    const nineDays = Array.from({ length: 9 }, (_, i) =>
      meal(i + 1, `2026-11-${String(2 + i).padStart(2, '0')}`),
    )
    expect(
      currentCycleProgress(
        'nutricion-semana',
        facts({ meals: nineDays, todayLocalDate: '2026-11-10' }),
      ),
    ).toEqual({ unit: 'run', current: 2, target: 7, labelKey: 'achievements.cycle.day' })
  })

  it('returns null for one-time achievements', () => {
    expect(currentCycleProgress('inaugural', facts())).toBeNull()
  })

  // T1.f2: el progreso visible no puede prometer un award que la elegibilidad
  // todavía no permite (día/semana/mes de activación).
  it('does not report progress for periods before the first eligible cycle', () => {
    const activationDay = facts({
      activationLocalDate: '2026-12-30',
      stepDays: [step(1, '2026-12-30', 12_000)],
      todayLocalDate: '2026-12-30',
    })
    expect(currentCycleProgress('diez-mil-dia', activationDay)).toEqual({
      unit: 'day',
      current: 0,
      target: 10_000,
      labelKey: 'achievements.cycle.day',
    })
    expect(
      currentCycleProgress(
        'doscientos-mil-mes',
        facts({
          activationLocalDate: '2026-12-30',
          stepDays: [step(1, '2026-12-30', 250_000)],
          todayLocalDate: '2026-12-30',
        }),
      ),
    ).toEqual({
      unit: 'month',
      current: 0,
      target: 200_000,
      labelKey: 'achievements.cycle.month',
    })

    // Semana de activación: aunque el volumen cumpla la meta, la primera semana
    // elegible es la siguiente.
    expect(
      currentCycleProgress(
        'volumen-semanal',
        facts({
          activationLocalDate: '2026-12-30',
          workouts: [workout(1, '2026-12-30')],
          completedSets: [set(1, 1, 20_000, 1)],
          todayLocalDate: '2026-12-31',
        }),
      ),
    ).toEqual({ unit: 'week', current: 0, target: 10_000, labelKey: 'achievements.cycle.week' })
  })

  it('does not report a run that started before the first eligible day', () => {
    const mealsFromActivation = [
      meal(1, '2026-12-30'),
      meal(2, '2026-12-31'),
      meal(3, '2027-01-01'),
    ]
    expect(
      currentCycleProgress(
        'nutricion-semana',
        facts({
          activationLocalDate: '2026-12-30',
          meals: mealsFromActivation,
          todayLocalDate: '2027-01-01',
        }),
      ),
    ).toEqual({ unit: 'run', current: 0, target: 7, labelKey: 'achievements.cycle.day' })
  })

  it('reports progress for every repeatable and only those', () => {
    const all = cycleProgressForAll(facts())
    expect(Object.keys(all).sort()).toEqual(Object.keys(REPEAT_POLICIES).sort())
    expect(all['inaugural']).toBeUndefined()
  })
})
