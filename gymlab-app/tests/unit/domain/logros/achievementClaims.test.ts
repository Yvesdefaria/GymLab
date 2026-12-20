// Propósito: Las políticas de claims repetibles definen períodos, rachas y acumulativos con claves idempotentes.
// Cubre: define repeatable achievement claim policy
import { describe, expect, it } from 'vitest'
import {
  currentCycleProgress,
  cycleProgressForAll,
  cumulativeBaseFromStats,
  evaluateClaimCandidates,
  policyActivationDates,
  prBaseFrom,
  REPEAT_POLICIES,
  withoutEventProgress,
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
  daysSinceFirstWorkoutTotal: 0,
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
  it('declara las políticas de período/racha y las acumulativas aprobadas', () => {
    expect(Object.keys(REPEAT_POLICIES).sort()).toEqual(
      [
        'consistencia-4s',
        'diez-mil-dia',
        'doscientos-mil-mes',
        'nutricion-semana',
        'volumen-semanal',
        'sesiones-50',
        'sesiones-500',
        'primer-ano',
        'millon-total',
        'pasos-50km',
        'cardio-60min',
        'cuerpo-30-pesos',
        'cuerpo-10-fotos',
        'nutricion-30-dias',
        'cincuenta-mil-semana',
        'maraton',
        'racha-7-dias',
        'racha-30-dias',
        'nutricion-proteina',
        'entreno-90min',
        'entreno-5-dias',
        'entreno-12-semanas',
        'racha-4',
        'pr-10kg',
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

  it('clips a run that started before the first eligible day', () => {
    const mealsFromActivation = [
      meal(1, '2026-12-30'),
      meal(2, '2026-12-31'),
      meal(3, '2027-01-01'),
    ]
    // La activación es el 12-30, así que la primera ventana elegible es 12-31:
    // el run se recorta y solo cuentan 12-31 y 01-01.
    expect(
      currentCycleProgress(
        'nutricion-semana',
        facts({
          activationLocalDate: '2026-12-30',
          meals: mealsFromActivation,
          todayLocalDate: '2027-01-01',
        }),
      ),
    ).toEqual({ unit: 'run', current: 2, target: 7, labelKey: 'achievements.cycle.day' })
  })

  it('does not report a run that ended before the eligible window', () => {
    expect(
      currentCycleProgress(
        'nutricion-semana',
        facts({
          activationLocalDate: '2026-12-30',
          meals: [meal(1, '2026-12-28'), meal(2, '2026-12-29')],
          todayLocalDate: '2027-01-02',
        }),
      ),
    ).toEqual({ unit: 'run', current: 0, target: 7, labelKey: 'achievements.cycle.day' })
  })

  it('reports progress for every repeatable and only those', () => {
    const all = cycleProgressForAll(facts())
    // El evento pr-10kg no tiene ciclo (T10): sin barra.
    const withCycle = Object.entries(REPEAT_POLICIES)
      .filter(([, policy]) => policy.kind !== 'event')
      .map(([id]) => id)
    expect(Object.keys(all).sort()).toEqual(withCycle.sort())
    expect(all['inaugural']).toBeUndefined()
    expect(all['pr-10kg']).toBeUndefined()
  })
})

// Follow-ups T1.f1 y f3–f10 del review de T1: bordes que el piloto no cubría.
describe('claim edge cases (T1 follow-ups)', () => {
  // T1.f1: un run que empezó antes de la activación se recorta a la primera
  // ventana elegible en vez de descartarse entero.
  it('clips a run that started before activation at the first eligible cycle', () => {
    const sixWeeks = [
      workout(1, '2026-10-26'),
      workout(2, '2026-11-02'),
      workout(3, '2026-11-09'),
      workout(4, '2026-11-16'),
      workout(5, '2026-11-23'),
      workout(6, '2026-11-30'),
    ]
    const candidates = evaluateClaimCandidates(
      facts({ workouts: sixWeeks, activationLocalDate: '2026-11-01', todayLocalDate: '2026-12-31' }),
    ).filter((candidate) => candidate.achievementId === 'consistencia-4s')

    // Semanas elegibles: 11-02, 11-09, 11-16, 11-23, 11-30 → 1 bloque desde la
    // primera elegible (no desde 10-26).
    expect(candidates.map((c) => c.claimKey)).toEqual(['consistencia-4s:run:week:2026-11-02:1'])
    expect(candidates[0]?.earnedLocalDate).toBe('2026-11-29')

    const progress = currentCycleProgress(
      'consistencia-4s',
      facts({ workouts: sixWeeks, activationLocalDate: '2026-11-01', todayLocalDate: '2026-11-30' }),
    )
    expect(progress?.current).toBe(1)
  })

  // T1.f3: la tabla de pasos es una fila por día con «última escritura gana»;
  // sumar filas duplicadas inventaría un claim de 10.000.
  it('does not double-count duplicate step rows for the same day', () => {
    const duplicated = evaluateClaimCandidates(
      facts({
        stepDays: [
          { ...step(1, '2026-11-05', 5_000) },
          { ...step(2, '2026-11-05', 5_000) },
        ],
        activationLocalDate: '2026-11-01',
        todayLocalDate: '2026-11-06',
      }),
    )
    expect(ids(duplicated)).not.toContain('diez-mil-dia:day:2026-11-05')

    const lastWriteWins = evaluateClaimCandidates(
      facts({
        stepDays: [step(1, '2026-11-05', 12_000), step(2, '2026-11-05', 3_000)],
        activationLocalDate: '2026-11-01',
        todayLocalDate: '2026-11-06',
      }),
    )
    expect(ids(lastWriteWins)).not.toContain('diez-mil-dia:day:2026-11-05')
  })

  // T1.f6: el múltiplo exacto de bloque muestra 0 hacia el próximo bloque, no
  // el bloque recién cobrado.
  it('shows zero toward the next block on an exact multiple', () => {
    const fourWeeks = [1, 2, 3, 4].map((i) =>
      workout(i, `2026-11-${String(1 + (i - 1) * 7).padStart(2, '0')}`),
    )
    expect(
      currentCycleProgress(
        'consistencia-4s',
        facts({ workouts: fourWeeks, activationLocalDate: '2026-10-25', todayLocalDate: '2026-11-26' }),
      )?.current,
    ).toBe(0)

    const fiveWeeks = [...fourWeeks, workout(5, '2026-11-30')]
    expect(
      currentCycleProgress(
        'consistencia-4s',
        facts({ workouts: fiveWeeks, activationLocalDate: '2026-10-25', todayLocalDate: '2026-12-01' }),
      )?.current,
    ).toBe(1)
  })

  // T1.f4: valores justo por debajo de la meta no generan claim.
  it('does not claim sub-target cycles', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        workouts: [workout(1, '2026-11-05')],
        completedSets: [set(1, 1, 9_999, 1)],
        stepDays: [step(1, '2026-11-06', 9_999), step(2, '2026-11-07', 199_999)],
        activationLocalDate: '2026-11-01',
        todayLocalDate: '2026-11-30',
      }),
    )
    expect(ids(candidates)).not.toContain('volumen-semanal:week:2026-11-02')
    expect(ids(candidates)).not.toContain('diez-mil-dia:day:2026-11-06')
    expect(ids(candidates)).not.toContain('doscientos-mil-mes:month:2026-11')
  })

  // T1.f5: la semana y el mes de activación no pagan aunque cumplan la meta.
  it('excludes the activation week and month even when the goal is met', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        workouts: [workout(1, '2026-12-03')],
        completedSets: [set(1, 1, 20_000, 1)],
        stepDays: [step(1, '2026-12-10', 250_000)],
        activationLocalDate: '2026-12-03',
        todayLocalDate: '2026-12-31',
      }),
    )
    expect(ids(candidates)).not.toContain('volumen-semanal:week:2026-11-30')
    expect(ids(candidates)).not.toContain('doscientos-mil-mes:month:2026-12')

    const eligible = evaluateClaimCandidates(
      facts({
        workouts: [workout(1, '2026-12-08')],
        completedSets: [set(1, 1, 10_000, 1)],
        activationLocalDate: '2026-12-03',
        todayLocalDate: '2026-12-31',
      }),
    )
    expect(ids(eligible)).toContain('volumen-semanal:week:2026-12-07')
  })

  // T1.f7: el set completo de repetibles, no solo una parte.
  it('returns the full repeatable candidate set for daily and monthly cycles', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        stepDays: [step(1, '2026-11-02', 100_000), step(2, '2026-11-03', 150_000)],
        activationLocalDate: '2026-10-01',
        todayLocalDate: '2026-11-30',
      }),
    )
      .filter((candidate) => REPEAT_POLICIES[candidate.achievementId])
      .map((candidate) => candidate.claimKey)
      .sort()

    // T9a: los mismos días también cumplen maraton (42k/día) y la semana de 50k.
    expect(candidates).toEqual([
      'cincuenta-mil-semana:week:2026-11-02',
      'diez-mil-dia:day:2026-11-02',
      'diez-mil-dia:day:2026-11-03',
      'doscientos-mil-mes:month:2026-11',
      'maraton:day:2026-11-02',
      'maraton:day:2026-11-03',
    ])
  })

  // T1.f8: bordes de calendario (semana que cruza el año, mes de 31 días y
  // febrero bisiesto).
  it('handles calendar boundaries', () => {
    const weekAcrossYear = evaluateClaimCandidates(
      facts({
        workouts: [workout(1, '2027-01-01')],
        completedSets: [set(1, 1, 10_000, 1)],
        activationLocalDate: '2026-12-01',
        todayLocalDate: '2027-01-05',
      }),
    )
    expect(ids(weekAcrossYear)).toContain('volumen-semanal:week:2026-12-28')

    const december = evaluateClaimCandidates(
      facts({
        stepDays: [step(1, '2026-12-10', 200_000)],
        activationLocalDate: '2026-11-15',
        todayLocalDate: '2027-01-05',
      }),
    ).find((candidate) => candidate.claimKey === 'doscientos-mil-mes:month:2026-12')
    expect(december?.earnedLocalDate).toBe('2026-12-31')

    const leapFebruary = evaluateClaimCandidates(
      facts({
        stepDays: [step(1, '2028-02-10', 200_000)],
        activationLocalDate: '2027-12-01',
        todayLocalDate: '2028-03-01',
      }),
    ).find((candidate) => candidate.claimKey === 'doscientos-mil-mes:month:2028-02')
    expect(leapFebruary?.earnedLocalDate).toBe('2028-02-29')
  })

  // T1.f9: entradas vacías no inventan candidatos ni progreso.
  it('returns nothing for empty inputs', () => {
    expect(evaluateClaimCandidates(facts())).toEqual([])
    expect(currentCycleProgress('diez-mil-dia', facts())?.current).toBe(0)
    expect(currentCycleProgress('consistencia-4s', facts())?.current).toBe(0)
    expect(currentCycleProgress('nutricion-semana', facts())?.current).toBe(0)
  })

  // T1.f10: la racha semanal a mitad de semana sigue contando la anterior.
  it('keeps the weekly run alive mid-week', () => {
    const threeWeeks = [workout(1, '2026-11-09'), workout(2, '2026-11-16'), workout(3, '2026-11-23')]
    expect(
      currentCycleProgress(
        'consistencia-4s',
        facts({ workouts: threeWeeks, activationLocalDate: '2026-11-01', todayLocalDate: '2026-12-01' }),
      )?.current,
    ).toBe(3)
  })

  describe('políticas acumulativas', () => {
    const cumulative = (achievementId: string, candidates: ReturnType<typeof evaluateClaimCandidates>) =>
      candidates.filter((candidate) => candidate.achievementId === achievementId)

    it('premia el primer múltiplo desde la base cero', () => {
      const candidates = evaluateClaimCandidates(
        facts({
          stats: emptyStats({ workoutCount: 500 }),
          cumulativeBase: { 'sesiones-500': 0 },
        }),
      )
      const claims = cumulative('sesiones-500', candidates)
      expect(claims.map((c) => c.claimKey)).toEqual(['sesiones-500:total:1'])
      expect(claims[0]?.earnedLocalDate).toBe('2026-12-31')
    })

    it('no premia el historial previo a la base', () => {
      const candidates = evaluateClaimCandidates(
        facts({
          stats: emptyStats({ workoutCount: 900 }),
          cumulativeBase: { 'sesiones-500': 500 },
        }),
      )
      expect(cumulative('sesiones-500', candidates)).toHaveLength(0)
    })

    it('acumula un reclamo por cada múltiplo alcanzado por encima de la base', () => {
      const candidates = evaluateClaimCandidates(
        facts({
          stats: emptyStats({ workoutCount: 1600 }),
          cumulativeBase: { 'sesiones-500': 500 },
        }),
      )
      expect(cumulative('sesiones-500', candidates).map((c) => c.claimKey)).toEqual([
        'sesiones-500:total:1',
        'sesiones-500:total:2',
      ])
    })

    it('el progreso muestra el resto hacia el próximo múltiplo', () => {
      const progress = currentCycleProgress(
        'sesiones-500',
        facts({
          stats: emptyStats({ workoutCount: 1120 }),
          cumulativeBase: { 'sesiones-500': 500 },
        }),
      )
      expect(progress).toEqual({
        unit: 'total',
        current: 120,
        target: 500,
        labelKey: 'achievements.cycle.total',
      })
    })

    it('primer-ano usa los días sin tope y arranca en la base', () => {
      const candidates = evaluateClaimCandidates(
        facts({
          stats: emptyStats({ daysSinceFirstWorkoutTotal: 740 }),
          cumulativeBase: { 'primer-ano': 365 },
        }),
      )
      expect(cumulative('primer-ano', candidates).map((c) => c.claimKey)).toEqual(['primer-ano:total:1'])
    })

    it('cumulativeBaseFromStats captura la medida actual de cada política', () => {
      const base = cumulativeBaseFromStats(
        emptyStats({
          workoutCount: 12,
          daysSinceFirstWorkoutTotal: 400,
          stepsTotal: 1_500_000,
          stepsDistanceKm: 120,
          cardioTotalSeconds: 7_200,
          bodyWeightCount: 4,
          progressPhotoCount: 2,
          mealDaysDistinct: 31,
        }),
      )
      expect(base['sesiones-500']).toBe(12)
      expect(base['primer-ano']).toBe(400)
      expect(base['millon-total']).toBe(1_500_000)
      expect(base['pasos-50km']).toBe(120)
      expect(base['cardio-60min']).toBe(7_200)
      expect(base['cuerpo-30-pesos']).toBe(4)
      expect(base['cuerpo-10-fotos']).toBe(2)
      expect(base['nutricion-30-dias']).toBe(31)
    })
  })
})

// T9a (paso 2): pasos por período y por bloque de días con 10k.
describe('logros de pasos repetibles (T9a)', () => {
  const of = (id: string, candidates: ReturnType<typeof evaluateClaimCandidates>) =>
    ids(candidates).filter((key) => key.startsWith(`${id}:`))
  const days = (start: string, count: number, steps: number, firstId = 100) =>
    Array.from({ length: count }, (_, i) => {
      const date = new Date(`${start}T12:00:00`)
      date.setDate(date.getDate() + i)
      const local = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      return step(firstId + i, local, steps)
    })

  it('maraton reclama cada día con 42.000 pasos y no con 41.999', () => {
    const candidates = evaluateClaimCandidates(
      facts({ stepDays: [step(1, '2026-12-02', 41_999), step(2, '2026-12-03', 42_000)] }),
    )
    expect(of('maraton', candidates)).toEqual(['maraton:day:2026-12-03'])
  })

  it('cincuenta-mil-semana reclama la semana con 50.000 y no con 49.999', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        stepDays: [
          step(1, '2026-11-30', 25_000),
          step(2, '2026-12-01', 24_999),
          step(3, '2026-12-07', 25_000),
          step(4, '2026-12-08', 25_000),
        ],
      }),
    )
    expect(of('cincuenta-mil-semana', candidates)).toEqual(['cincuenta-mil-semana:week:2026-12-07'])
  })

  it('racha-7-dias no reclama 6 días y reclama un bloque con 7', () => {
    expect(of('racha-7-dias', evaluateClaimCandidates(facts({ stepDays: days('2026-12-01', 6, 10_000) })))).toEqual([])
    expect(of('racha-7-dias', evaluateClaimCandidates(facts({ stepDays: days('2026-12-01', 7, 10_000) })))).toEqual([
      'racha-7-dias:run:day:2026-12-01:1',
    ])
  })

  it('racha-7-dias da un solo bloque con 13 días y dos con 14', () => {
    expect(of('racha-7-dias', evaluateClaimCandidates(facts({ stepDays: days('2026-12-01', 13, 10_000) })))).toHaveLength(1)
    expect(of('racha-7-dias', evaluateClaimCandidates(facts({ stepDays: days('2026-12-01', 14, 10_000) })))).toEqual([
      'racha-7-dias:run:day:2026-12-01:1',
      'racha-7-dias:run:day:2026-12-01:2',
    ])
  })

  it('un día con 9.999 pasos corta la racha y la reinicia', () => {
    const stepDays = [
      ...days('2026-12-01', 4, 10_000),
      step(50, '2026-12-05', 9_999),
      ...days('2026-12-06', 7, 10_000, 200),
    ]
    expect(of('racha-7-dias', evaluateClaimCandidates(facts({ stepDays })))).toEqual([
      'racha-7-dias:run:day:2026-12-06:1',
    ])
  })

  it('racha-30-dias no reclama 29 días y reclama con 30', () => {
    expect(of('racha-30-dias', evaluateClaimCandidates(facts({ stepDays: days('2026-11-10', 29, 10_000) })))).toEqual([])
    expect(of('racha-30-dias', evaluateClaimCandidates(facts({ stepDays: days('2026-11-10', 30, 10_000) })))).toEqual([
      'racha-30-dias:run:day:2026-11-10:1',
    ])
  })

  it('no duplica el mismo ciclo con filas repetidas del día', () => {
    const candidates = evaluateClaimCandidates(
      facts({ stepDays: [step(1, '2026-12-03', 42_000), step(2, '2026-12-03', 43_000)] }),
    )
    expect(of('maraton', candidates)).toEqual(['maraton:day:2026-12-03'])
  })

  it('respeta la activación propia de una política nueva', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        stepDays: [step(1, '2026-12-03', 42_000), step(2, '2026-12-12', 42_000)],
        policyActivation: { maraton: '2026-12-11' },
      }),
    )
    expect(of('maraton', candidates)).toEqual(['maraton:day:2026-12-12'])
    // El piloto sigue usando la activación global (comportamiento previo).
    expect(of('diez-mil-dia', candidates)).toEqual([
      'diez-mil-dia:day:2026-12-03',
      'diez-mil-dia:day:2026-12-12',
    ])
  })

  it('policyActivationDates fija hoy solo para las políticas nuevas que falten', () => {
    expect(policyActivationDates({ maraton: '2026-12-01' }, '2026-12-11')).toEqual({
      maraton: '2026-12-01',
      'cincuenta-mil-semana': '2026-12-11',
      'racha-7-dias': '2026-12-11',
      'racha-30-dias': '2026-12-11',
      'nutricion-proteina': '2026-12-11',
      'entreno-90min': '2026-12-11',
      'entreno-5-dias': '2026-12-11',
      'entreno-12-semanas': '2026-12-11',
      'racha-4': '2026-12-11',
    })
    expect(policyActivationDates(null, '2026-12-11')).not.toHaveProperty('diez-mil-dia')
  })

  it('muestra el progreso del ciclo actual de cada política nueva', () => {
    const current = facts({
      stepDays: [...days('2026-12-27', 3, 10_000), step(9, '2026-12-30', 12_000), step(10, '2026-12-31', 30_000)],
    })
    expect(currentCycleProgress('maraton', current)).toMatchObject({ unit: 'day', current: 30_000, target: 42_000 })
    expect(currentCycleProgress('cincuenta-mil-semana', current)).toMatchObject({ unit: 'week', target: 50_000 })
    expect(currentCycleProgress('racha-7-dias', current)).toMatchObject({ unit: 'run', current: 5, target: 7 })
    expect(currentCycleProgress('racha-30-dias', current)).toMatchObject({ unit: 'run', current: 5, target: 30 })
  })
})

// T9b (paso 2): proteína por día.
describe('logro de proteína repetible (T9b)', () => {
  const proteinMeal = (id: number, localDate: string, ...grams: number[]): MealEntry => ({
    ...meal(id, localDate),
    items: grams.map((proteinG) => ({ proteinG }) as MealEntry['items'][number]),
  })
  const of = (candidates: ReturnType<typeof evaluateClaimCandidates>) =>
    ids(candidates).filter((key) => key.startsWith('nutricion-proteina:'))

  it('reclama el día con 150 g y no con 149', () => {
    const candidates = evaluateClaimCandidates(
      facts({ meals: [proteinMeal(1, '2026-12-02', 149), proteinMeal(2, '2026-12-03', 150)] }),
    )
    expect(of(candidates)).toEqual(['nutricion-proteina:day:2026-12-03'])
  })

  it('suma la proteína de todas las comidas del día y da un claim por día', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        meals: [
          proteinMeal(1, '2026-12-04', 80, 20),
          proteinMeal(2, '2026-12-04', 50),
          proteinMeal(3, '2026-12-05', 160),
        ],
      }),
    )
    expect(of(candidates)).toEqual([
      'nutricion-proteina:day:2026-12-04',
      'nutricion-proteina:day:2026-12-05',
    ])
  })

  it('no reclama días sin comidas ni comidas sin proteína', () => {
    expect(of(evaluateClaimCandidates(facts({ meals: [meal(1, '2026-12-04')] })))).toEqual([])
    expect(of(evaluateClaimCandidates(facts()))).toEqual([])
  })

  it('respeta la activación propia de la política', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        meals: [proteinMeal(1, '2026-12-05', 200), proteinMeal(2, '2026-12-12', 200)],
        policyActivation: { 'nutricion-proteina': '2026-12-11' },
      }),
    )
    expect(of(candidates)).toEqual(['nutricion-proteina:day:2026-12-12'])
  })

  it('muestra la proteína de hoy como progreso del ciclo', () => {
    expect(
      currentCycleProgress('nutricion-proteina', facts({ meals: [proteinMeal(1, '2026-12-31', 90, 10)] })),
    ).toMatchObject({ unit: 'day', current: 100, target: 150 })
  })
})

// T9c (paso 2): logros de entreno por día y por bloque.
describe('logros de entreno repetibles (T9c)', () => {
  const of = (id: string, candidates: ReturnType<typeof evaluateClaimCandidates>) =>
    ids(candidates).filter((key) => key.startsWith(`${id}:`))
  const session = (id: number, localDate: string, minutes: number | null): Workout => ({
    ...workout(id, localDate),
    startedAt: `${localDate}T10:00:00.000Z`,
    finishedAt:
      minutes === null ? null : new Date(Date.parse(`${localDate}T10:00:00.000Z`) + minutes * 60_000).toISOString(),
  })
  const addDays = (start: string, n: number) => {
    const date = new Date(`${start}T12:00:00`)
    date.setDate(date.getDate() + n)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }
  const dailyWorkouts = (start: string, count: number, firstId = 100) =>
    Array.from({ length: count }, (_, i) => workout(firstId + i, addDays(start, i)))
  // `perWeek` sesiones (lunes, martes, miércoles…) en `weeks` semanas seguidas.
  const weeklyWorkouts = (monday: string, weeks: number, perWeek: number, firstId = 300) =>
    Array.from({ length: weeks * perWeek }, (_, i) =>
      workout(firstId + i, addDays(monday, Math.floor(i / perWeek) * 7 + (i % perWeek))),
    )

  it('entreno-90min reclama el día con una sesión de 90 min y no de 89', () => {
    const candidates = evaluateClaimCandidates(
      facts({ workouts: [session(1, '2026-12-02', 89), session(2, '2026-12-03', 90)] }),
    )
    expect(of('entreno-90min', candidates)).toEqual(['entreno-90min:day:2026-12-03'])
  })

  it('entreno-90min da un claim por día aunque haya dos sesiones largas, e ignora la sesión en curso', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        workouts: [session(1, '2026-12-04', 95), session(2, '2026-12-04', 120), session(3, '2026-12-05', null)],
      }),
    )
    expect(of('entreno-90min', candidates)).toEqual(['entreno-90min:day:2026-12-04'])
  })

  it('entreno-5-dias no reclama 4 días seguidos y reclama un bloque por cada 5', () => {
    expect(of('entreno-5-dias', evaluateClaimCandidates(facts({ workouts: dailyWorkouts('2026-12-01', 4) })))).toEqual([])
    expect(of('entreno-5-dias', evaluateClaimCandidates(facts({ workouts: dailyWorkouts('2026-12-01', 10) })))).toEqual([
      'entreno-5-dias:run:day:2026-12-01:1',
      'entreno-5-dias:run:day:2026-12-01:2',
    ])
  })

  it('entreno-12-semanas no reclama 11 semanas y reclama con 12', () => {
    const early = { activationLocalDate: '2026-08-01' }
    expect(
      of('entreno-12-semanas', evaluateClaimCandidates(facts({ ...early, workouts: weeklyWorkouts('2026-08-03', 11, 1) }))),
    ).toEqual([])
    expect(
      of('entreno-12-semanas', evaluateClaimCandidates(facts({ ...early, workouts: weeklyWorkouts('2026-08-03', 12, 1) }))),
    ).toEqual(['entreno-12-semanas:run:week:2026-08-03:1'])
  })

  it('racha-4 exige 3+ sesiones en cada una de 4 semanas seguidas', () => {
    expect(of('racha-4', evaluateClaimCandidates(facts({ workouts: weeklyWorkouts('2026-11-02', 4, 3) })))).toEqual([
      'racha-4:run:week:2026-11-02:1',
    ])
    // Una semana con 2 sesiones corta el bloque aunque haya entrenado.
    const broken = [...weeklyWorkouts('2026-11-02', 2, 3), ...weeklyWorkouts('2026-11-16', 1, 2, 400), ...weeklyWorkouts('2026-11-23', 2, 3, 500)]
    expect(of('racha-4', evaluateClaimCandidates(facts({ workouts: broken })))).toEqual([])
  })

  it('muestra el progreso del ciclo actual de los logros de entreno', () => {
    const current = facts({
      workouts: [...dailyWorkouts('2026-12-29', 3), session(9, '2026-12-31', 75), ...weeklyWorkouts('2026-12-14', 3, 3)],
    })
    expect(currentCycleProgress('entreno-90min', current)).toMatchObject({ unit: 'day', current: 75, target: 90 })
    // 28/12 (semanal) + 29–31/12 (diarios) = 4 días seguidos.
    expect(currentCycleProgress('entreno-5-dias', current)).toMatchObject({ unit: 'run', current: 4, target: 5 })
    expect(currentCycleProgress('racha-4', current)).toMatchObject({ unit: 'run', target: 4 })
  })
})

// T10 (paso 3): evento pr-10kg por ejercicio e hito, sin barra.
describe('pr-10kg como evento por ejercicio (T10)', () => {
  const lift = (id: number, exerciseId: number, weightKg: number, createdAt: string, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({
    ...set(id, 1, weightKg, 5),
    exerciseId,
    createdAt,
    ...extra,
  })
  const of = (candidates: ReturnType<typeof evaluateClaimCandidates>) =>
    ids(candidates).filter((key) => key.startsWith('pr-10kg:'))

  it('prBaseFrom captura el récord actual de cada ejercicio al activar', () => {
    const sets = [
      lift(1, 1, 80, '2026-11-01T10:00:00.000Z'),
      lift(2, 1, 100, '2026-11-08T10:00:00.000Z'),
      lift(3, 2, 40, '2026-11-08T10:00:00.000Z'),
    ]
    expect(prBaseFrom(null, sets)).toEqual({ 1: 100, 2: 40 })
  })

  it('prBaseFrom conserva la base guardada y usa el primer peso de un ejercicio nuevo', () => {
    const sets = [
      lift(1, 1, 130, '2026-12-01T10:00:00.000Z'),
      lift(2, 3, 50, '2026-12-02T10:00:00.000Z'),
      lift(3, 3, 65, '2026-12-03T10:00:00.000Z'),
    ]
    expect(prBaseFrom({ 1: 100 }, sets)).toEqual({ 1: 100, 3: 50 })
  })

  it('reclama un hito por cada 10 kg sobre la base y no antes', () => {
    const base = { prBase: { 1: 100 } }
    expect(of(evaluateClaimCandidates(facts({ ...base, completedSets: [lift(1, 1, 109.5, '2026-12-01T10:00:00.000Z')] })))).toEqual([])
    expect(of(evaluateClaimCandidates(facts({ ...base, completedSets: [lift(1, 1, 110, '2026-12-01T10:00:00.000Z')] })))).toEqual([
      'pr-10kg:exercise:1:110',
    ])
    expect(of(evaluateClaimCandidates(facts({ ...base, completedSets: [lift(1, 1, 125, '2026-12-01T10:00:00.000Z')] })))).toEqual([
      'pr-10kg:exercise:1:110',
      'pr-10kg:exercise:1:120',
    ])
  })

  it('cada ejercicio tiene su propia escalera de hitos', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        prBase: { 1: 100, 2: 40 },
        completedSets: [lift(1, 1, 110, '2026-12-01T10:00:00.000Z'), lift(2, 2, 52.5, '2026-12-01T10:00:00.000Z')],
      }),
    )
    expect(of(candidates)).toEqual(['pr-10kg:exercise:1:110', 'pr-10kg:exercise:2:50'])
  })

  it('ignora series de calentamiento, de peso corporal (0 kg) y ejercicios sin base', () => {
    const candidates = evaluateClaimCandidates(
      facts({
        prBase: { 1: 100 },
        completedSets: [
          lift(1, 1, 150, '2026-12-01T10:00:00.000Z', { isWarmup: true }),
          lift(2, 1, 0, '2026-12-01T10:00:00.000Z'),
          lift(3, 9, 200, '2026-12-01T10:00:00.000Z'),
        ],
      }),
    )
    expect(of(candidates)).toEqual([])
  })

  it('withoutEventProgress quita la barra de hito único del evento y deja el resto', () => {
    const filtered = withoutEventProgress({ 'pr-10kg': 1, inaugural: 2, 'sesiones-50': 3 })
    expect(filtered).toEqual({ inaugural: 2, 'sesiones-50': 3 })
  })

  it('no muestra barra de ciclo y ya no se cobra como hito único', () => {
    expect(currentCycleProgress('pr-10kg', facts({ prBase: { 1: 100 } }))).toBeNull()
    const candidates = evaluateClaimCandidates(facts({ stats: emptyStats({ maxPrDeltaKg: 40 }) }))
    expect(ids(candidates)).not.toContain('pr-10kg:once')
  })
})
