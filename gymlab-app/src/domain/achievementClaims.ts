// Política declarativa de logros repetibles y candidatos de claim (dominio puro).
// Un candidato se identifica por una clave natural determinista; el repositorio
// garantiza que esa clave se persiste una sola vez. Sin Dexie, React ni reloj.
import type { I18nKey } from '@/contracts/i18nKey'
import { ACHIEVEMENTS } from './achievements'
import {
  progressForAll,
  readMeasure,
  type AchievementStats,
  type MeasureKey,
} from './achievementProgress'
import { addLocalDays, diffLocalDays, weekStartKey } from './dates'
import {
  currentRunLength,
  firstWeightByExercise,
  longestSessionByDay,
  maximalRuns,
  peakWeightByExercise,
  proteinByDay,
  qualifyingBusyWeekStarts,
  qualifyingWorkoutDates,
  qualifyingMealDates,
  qualifyingStepDates,
  qualifyingWeekStarts,
  stepsByDay,
  stepsByMonth,
  stepsByWeek,
  volumeByWeek,
} from './achievementCycleStats'
import type { DailyStepsEntry, MealEntry, Workout, WorkoutSet } from './types'

export type RepeatUnit = 'day' | 'week' | 'month'
export type CycleMeasure = 'volume' | 'steps' | 'protein' | 'sessionMinutes'
export type RunMeasure =
  | 'workoutWeeks'
  | 'mealDays'
  | 'stepDays10k'
  | 'workoutDays'
  | 'busyWorkoutWeeks'

export type RepeatPolicy =
  | {
      kind: 'period'
      unit: RepeatUnit
      measure: CycleMeasure
      target: number
      criteriaVersion: string
      // Política sumada después de la activación global: arranca en su propia
      // fecha para no re-pagar días que ya se ganaron como `:once`.
      ownActivation?: true
    }
  | {
      kind: 'run'
      unit: 'day' | 'week'
      measure: RunMeasure
      blockSize: number
      criteriaVersion: string
      ownActivation?: true
    }
  | {
      // Acumulación: cada `step` unidades totales dan un reclamo. La base se
      // fija al activar la política (no se premia el historial previo).
      kind: 'cumulative'
      measure: MeasureKey
      step: number
      criteriaVersion: string
    }
  | {
      // Evento: cada `step` kg sobre el hito anterior de un ejercicio. La base
      // por ejercicio es el récord al activar (sin retroactividad) y no hay barra.
      kind: 'event'
      step: number
      criteriaVersion: string
    }

type CyclePolicy = Extract<RepeatPolicy, { kind: 'period' | 'run' }>

// Mapa aprobado 24/12 (spec, Revisión 2026-12-11): período, bloque y acumulación.
export const REPEAT_POLICIES: Readonly<Record<string, RepeatPolicy>> = {
  'volumen-semanal': {
    kind: 'period',
    unit: 'week',
    measure: 'volume',
    target: 10_000,
    criteriaVersion: '1',
  },
  'diez-mil-dia': {
    kind: 'period',
    unit: 'day',
    measure: 'steps',
    target: 10_000,
    criteriaVersion: '1',
  },
  'doscientos-mil-mes': {
    kind: 'period',
    unit: 'month',
    measure: 'steps',
    target: 200_000,
    criteriaVersion: '1',
  },
  'consistencia-4s': {
    kind: 'run',
    unit: 'week',
    measure: 'workoutWeeks',
    blockSize: 4,
    criteriaVersion: '1',
  },
  'nutricion-semana': {
    kind: 'run',
    unit: 'day',
    measure: 'mealDays',
    blockSize: 7,
    criteriaVersion: '1',
  },
  // Paso 2 (T9a): pasos por período y por bloque de días con 10k.
  'cincuenta-mil-semana': {
    kind: 'period',
    unit: 'week',
    measure: 'steps',
    target: 50_000,
    criteriaVersion: '1',
    ownActivation: true,
  },
  maraton: {
    kind: 'period',
    unit: 'day',
    measure: 'steps',
    target: 42_000,
    criteriaVersion: '1',
    ownActivation: true,
  },
  'racha-7-dias': {
    kind: 'run',
    unit: 'day',
    measure: 'stepDays10k',
    blockSize: 7,
    criteriaVersion: '1',
    ownActivation: true,
  },
  'racha-30-dias': {
    kind: 'run',
    unit: 'day',
    measure: 'stepDays10k',
    blockSize: 30,
    criteriaVersion: '1',
    ownActivation: true,
  },
  // Paso 2 (T9b): proteína por día.
  'nutricion-proteina': {
    kind: 'period',
    unit: 'day',
    measure: 'protein',
    target: 150,
    criteriaVersion: '1',
    ownActivation: true,
  },
  // Paso 2 (T9c): entreno por día y por bloque.
  'entreno-90min': {
    kind: 'period',
    unit: 'day',
    measure: 'sessionMinutes',
    target: 90,
    criteriaVersion: '1',
    ownActivation: true,
  },
  'entreno-5-dias': {
    kind: 'run',
    unit: 'day',
    measure: 'workoutDays',
    blockSize: 5,
    criteriaVersion: '1',
    ownActivation: true,
  },
  'entreno-12-semanas': {
    kind: 'run',
    unit: 'week',
    measure: 'workoutWeeks',
    blockSize: 12,
    criteriaVersion: '1',
    ownActivation: true,
  },
  'racha-4': {
    kind: 'run',
    unit: 'week',
    measure: 'busyWorkoutWeeks',
    blockSize: 4,
    criteriaVersion: '1',
    ownActivation: true,
  },
  // Paso 3 (T10): pr-10kg por ejercicio e hito; solo series con peso > 0.
  'pr-10kg': { kind: 'event', step: 10, criteriaVersion: '1' },
  // Acumulación (paso 1 del rediseño de repetición): cada N total premia una
  // vez. La base se captura al activar y no se retrocede.
  'sesiones-50': { kind: 'cumulative', measure: 'workoutCount', step: 50, criteriaVersion: '1' },
  'sesiones-500': { kind: 'cumulative', measure: 'workoutCount', step: 500, criteriaVersion: '1' },
  'primer-ano': {
    kind: 'cumulative',
    measure: 'daysSinceFirstWorkoutTotal',
    step: 365,
    criteriaVersion: '1',
  },
  'millon-total': { kind: 'cumulative', measure: 'stepsTotal', step: 1_000_000, criteriaVersion: '1' },
  'pasos-50km': { kind: 'cumulative', measure: 'stepsDistanceKm', step: 50, criteriaVersion: '1' },
  'cardio-60min': { kind: 'cumulative', measure: 'cardioTotalSeconds', step: 3_600, criteriaVersion: '1' },
  'cuerpo-30-pesos': { kind: 'cumulative', measure: 'bodyWeightCount', step: 30, criteriaVersion: '1' },
  'cuerpo-10-fotos': { kind: 'cumulative', measure: 'progressPhotoCount', step: 10, criteriaVersion: '1' },
  'nutricion-30-dias': { kind: 'cumulative', measure: 'mealDaysDistinct', step: 30, criteriaVersion: '1' },
}

export interface AchievementClaimCandidate {
  achievementId: string
  claimKey: string
  cycleKey: string
  earnedLocalDate: string
  criteriaVersion: string
}

export interface ClaimEvaluationFacts {
  workouts: Workout[]
  completedSets: WorkoutSet[]
  stepDays: DailyStepsEntry[]
  meals: MealEntry[]
  stats: AchievementStats
  // Valor de cada medida acumulativa al activar la política (por logro).
  cumulativeBase?: Record<string, number>
  // Fecha de activación propia de las políticas `ownActivation` (por logro).
  policyActivation?: Record<string, string>
  // Base de pr-10kg por ejercicio (id→kg); sin base el ejercicio no se evalúa.
  prBase?: Record<string, number>
  activationLocalDate: string
  todayLocalDate: string
}

export interface CycleProgress {
  unit: RepeatUnit | 'run' | 'total'
  current: number
  target: number
  labelKey: I18nKey
}

const CYCLE_LABEL_KEY: Record<RepeatUnit | 'total', I18nKey> = {
  day: 'achievements.cycle.day',
  week: 'achievements.cycle.week',
  month: 'achievements.cycle.month',
  total: 'achievements.cycle.total',
}

const claimKey = (achievementId: string, cycleKey: string): string =>
  `${achievementId}:${cycleKey}`

const firstOfNextMonth = (date: string): string => {
  const [year, month] = date.split('-').map(Number)
  return month === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(month + 1).padStart(2, '0')}-01`
}

const lastOfMonth = (month: string): string => {
  const [year, monthNumber] = month.split('-').map(Number)
  const days = new Date(year, monthNumber, 0).getDate()
  return `${month}-${String(days).padStart(2, '0')}`
}

const firstEligibleStart = (
  policy: CyclePolicy,
  activation: string,
): string => {
  if (policy.unit === 'day') return addLocalDays(activation, 1)
  if (policy.unit === 'week') return addLocalDays(weekStartKey(activation), 7)
  return firstOfNextMonth(activation)
}

// La activación efectiva es la más tardía entre la global y la propia.
const activationFor = (achievementId: string, facts: ClaimEvaluationFacts): string => {
  const own = facts.policyActivation?.[achievementId]
  return own && own > facts.activationLocalDate ? own : facts.activationLocalDate
}

// Completa la activación propia de las políticas nuevas que todavía no la
// tienen (hoy); las ya guardadas no se pisan. El hook la persiste en meta.
export const policyActivationDates = (
  stored: Record<string, string> | null,
  todayLocalDate: string,
): Record<string, string> => {
  const dates: Record<string, string> = {}
  for (const [achievementId, policy] of Object.entries(REPEAT_POLICIES)) {
    if ((policy.kind === 'period' || policy.kind === 'run') && policy.ownActivation)
      dates[achievementId] = todayLocalDate
  }
  return { ...dates, ...(stored ?? {}) }
}

const periodStart = (unit: RepeatUnit, date: string): string => {
  if (unit === 'day') return date
  if (unit === 'week') return weekStartKey(date)
  return `${date.slice(0, 7)}-01`
}

const periodEnd = (unit: RepeatUnit, start: string): string => {
  if (unit === 'day') return start
  if (unit === 'week') return addLocalDays(start, 6)
  return lastOfMonth(start.slice(0, 7))
}

const cycleKeyFor = (unit: RepeatUnit, start: string): string => {
  if (unit === 'day') return `day:${start}`
  if (unit === 'week') return `week:${start}`
  return `month:${start.slice(0, 7)}`
}

const periodStarts = (unit: RepeatUnit, first: string, today: string): string[] => {
  const starts: string[] = []
  let cursor = first
  // Tope defensivo: una activación corrupta no debe generar un bucle sin fin.
  for (let i = 0; i < 5_000 && cursor <= today; i++) {
    starts.push(cursor)
    cursor =
      unit === 'day'
        ? addLocalDays(cursor, 1)
        : unit === 'week'
          ? addLocalDays(cursor, 7)
          : firstOfNextMonth(cursor)
  }
  return starts
}

interface PeriodMaps {
  volume: Map<string, number>
  stepsDay: Map<string, number>
  stepsWeek: Map<string, number>
  stepsMonth: Map<string, number>
  proteinDay: Map<string, number>
  sessionDay: Map<string, number>
}

const buildPeriodMaps = (facts: ClaimEvaluationFacts): PeriodMaps => ({
  volume: volumeByWeek(facts.workouts, facts.completedSets),
  stepsDay: stepsByDay(facts.stepDays),
  stepsWeek: stepsByWeek(facts.stepDays),
  stepsMonth: stepsByMonth(facts.stepDays),
  proteinDay: proteinByDay(facts.meals),
  sessionDay: longestSessionByDay(facts.workouts),
})

const periodMeasure = (
  policy: Extract<RepeatPolicy, { kind: 'period' }>,
  start: string,
  maps: PeriodMaps,
): number => {
  if (policy.measure === 'volume') return maps.volume.get(weekStartKey(start)) ?? 0
  // La proteína solo se declara por día (no hay meta semanal ni mensual).
  if (policy.measure === 'protein') return maps.proteinDay.get(start) ?? 0
  if (policy.measure === 'sessionMinutes') return maps.sessionDay.get(start) ?? 0
  if (policy.unit === 'day') return maps.stepsDay.get(start) ?? 0
  if (policy.unit === 'week') return maps.stepsWeek.get(weekStartKey(start)) ?? 0
  return maps.stepsMonth.get(start.slice(0, 7)) ?? 0
}

const periodCandidates = (
  achievementId: string,
  policy: Extract<RepeatPolicy, { kind: 'period' }>,
  facts: ClaimEvaluationFacts,
  maps: PeriodMaps,
): AchievementClaimCandidate[] => {
  const first = firstEligibleStart(policy, activationFor(achievementId, facts))
  const candidates: AchievementClaimCandidate[] = []
  for (const start of periodStarts(policy.unit, first, facts.todayLocalDate)) {
    if (periodMeasure(policy, start, maps) < policy.target) continue
    const end = periodEnd(policy.unit, start)
    const cycleKey = cycleKeyFor(policy.unit, start)
    candidates.push({
      achievementId,
      claimKey: claimKey(achievementId, cycleKey),
      cycleKey,
      earnedLocalDate: end <= facts.todayLocalDate ? end : facts.todayLocalDate,
      criteriaVersion: policy.criteriaVersion,
    })
  }
  return candidates
}

const STEP_DAY_TARGET = 10_000
const BUSY_WEEK_SESSIONS = 3

const runDates = (policy: Extract<RepeatPolicy, { kind: 'run' }>, facts: ClaimEvaluationFacts) => {
  if (policy.measure === 'workoutWeeks') return qualifyingWeekStarts(facts.workouts)
  if (policy.measure === 'stepDays10k') return qualifyingStepDates(facts.stepDays, STEP_DAY_TARGET)
  if (policy.measure === 'workoutDays') return qualifyingWorkoutDates(facts.workouts)
  if (policy.measure === 'busyWorkoutWeeks')
    return qualifyingBusyWeekStarts(facts.workouts, BUSY_WEEK_SESSIONS)
  return qualifyingMealDates(facts.meals)
}

// T1.f1: un run que empezó antes de la activación se recorta a la primera
// ventana elegible en vez de descartarse entero (los bloques previos no se pagan).
const clipToEligible = (
  run: { start: string; end: string; length: number },
  firstEligible: string,
  gapDays: number,
): { start: string; end: string; length: number } => {
  if (run.start >= firstEligible) return run
  const length = Math.floor(diffLocalDays(firstEligible, run.end) / gapDays) + 1
  return { start: firstEligible, end: run.end, length }
}

const runCandidates = (
  achievementId: string,
  policy: Extract<RepeatPolicy, { kind: 'run' }>,
  facts: ClaimEvaluationFacts,
): AchievementClaimCandidate[] => {
  const first = firstEligibleStart(policy, activationFor(achievementId, facts))
  const gapDays = policy.unit === 'week' ? 7 : 1
  const unitDays = policy.unit === 'week' ? 7 : 1
  const runs = maximalRuns(runDates(policy, facts), gapDays)
    .filter((run) => run.end >= first)
    .map((run) => clipToEligible(run, first, gapDays))

  const candidates: AchievementClaimCandidate[] = []
  for (const run of runs) {
    const blocks = Math.floor(run.length / policy.blockSize)
    for (let block = 1; block <= blocks; block++) {
      const end = addLocalDays(run.start, block * policy.blockSize * unitDays - 1)
      if (end > facts.todayLocalDate) continue
      const cycleKey = `run:${policy.unit}:${run.start}:${block}`
      candidates.push({
        achievementId,
        claimKey: claimKey(achievementId, cycleKey),
        cycleKey,
        earnedLocalDate: end,
        criteriaVersion: policy.criteriaVersion,
      })
    }
  }
  return candidates
}

const cumulativeCandidates = (
  achievementId: string,
  policy: Extract<RepeatPolicy, { kind: 'cumulative' }>,
  facts: ClaimEvaluationFacts,
): AchievementClaimCandidate[] => {
  const base = facts.cumulativeBase?.[achievementId] ?? 0
  const measure = readMeasure(policy.measure, facts.stats)
  const deserved = Math.floor(Math.max(0, measure - base) / policy.step)
  const candidates: AchievementClaimCandidate[] = []
  for (let multiple = 1; multiple <= deserved; multiple++) {
    const cycleKey = `total:${multiple}`
    candidates.push({
      achievementId,
      claimKey: claimKey(achievementId, cycleKey),
      cycleKey,
      earnedLocalDate: facts.todayLocalDate,
      criteriaVersion: policy.criteriaVersion,
    })
  }
  return candidates
}

// Base de las políticas acumulativas con el bag actual: se persiste una sola
// vez al activar para no premiar el historial previo (decisión de producto).
export const cumulativeBaseFromStats = (stats: AchievementStats): Record<string, number> => {
  const base: Record<string, number> = {}
  for (const [achievementId, policy] of Object.entries(REPEAT_POLICIES)) {
    if (policy.kind === 'cumulative') base[achievementId] = readMeasure(policy.measure, stats)
  }
  return base
}

// Base de pr-10kg: al activar (sin base guardada) toma el récord actual de cada
// ejercicio; después, un ejercicio nuevo arranca en su primer peso cargado.
export const prBaseFrom = (
  stored: Record<string, number> | null,
  completedSets: WorkoutSet[],
): Record<string, number> => {
  const source = stored ? firstWeightByExercise(completedSets) : peakWeightByExercise(completedSets)
  const base: Record<string, number> = {}
  for (const [exerciseId, kg] of source) base[String(exerciseId)] = kg
  return { ...base, ...(stored ?? {}) }
}

const milestoneKey = (kg: number): string => String(Number(kg.toFixed(2)))

const eventCandidates = (
  achievementId: string,
  policy: Extract<RepeatPolicy, { kind: 'event' }>,
  facts: ClaimEvaluationFacts,
): AchievementClaimCandidate[] => {
  const peaks = peakWeightByExercise(facts.completedSets)
  const candidates: AchievementClaimCandidate[] = []
  for (const [exerciseId, base] of Object.entries(facts.prBase ?? {})) {
    const peak = peaks.get(Number(exerciseId))
    if (peak === undefined) continue
    // Epsilon: pesos con decimales (62.5) no deben perder un hito por redondeo.
    const reached = Math.floor((peak - base) / policy.step + 1e-9)
    for (let milestone = 1; milestone <= reached; milestone++) {
      const cycleKey = `exercise:${exerciseId}:${milestoneKey(base + milestone * policy.step)}`
      candidates.push({
        achievementId,
        claimKey: claimKey(achievementId, cycleKey),
        cycleKey,
        earnedLocalDate: facts.todayLocalDate,
        criteriaVersion: policy.criteriaVersion,
      })
    }
  }
  return candidates
}

const onceCandidates = (facts: ClaimEvaluationFacts): AchievementClaimCandidate[] => {
  const progress = progressForAll(facts.stats)
  const candidates: AchievementClaimCandidate[] = []
  for (const achievement of ACHIEVEMENTS) {
    if (REPEAT_POLICIES[achievement.id]) continue
    if (!progress[achievement.id]?.completed) continue
    candidates.push({
      achievementId: achievement.id,
      claimKey: claimKey(achievement.id, 'once'),
      cycleKey: 'once',
      earnedLocalDate: facts.todayLocalDate,
      criteriaVersion: '1',
    })
  }
  return candidates
}

export const evaluateClaimCandidates = (
  facts: ClaimEvaluationFacts,
): AchievementClaimCandidate[] => {
  const maps = buildPeriodMaps(facts)

  const candidates: AchievementClaimCandidate[] = []
  for (const [achievementId, policy] of Object.entries(REPEAT_POLICIES)) {
    candidates.push(
      ...(policy.kind === 'period'
        ? periodCandidates(achievementId, policy, facts, maps)
        : policy.kind === 'run'
          ? runCandidates(achievementId, policy, facts)
          : policy.kind === 'cumulative'
            ? cumulativeCandidates(achievementId, policy, facts)
            : eventCandidates(achievementId, policy, facts)),
    )
  }
  candidates.push(...onceCandidates(facts))
  return candidates
}

export const currentCycleProgress = (
  achievementId: string,
  facts: ClaimEvaluationFacts,
): CycleProgress | null => {
  const policy = REPEAT_POLICIES[achievementId]
  // El evento no tiene ciclo: sin barra, el ×N vive en el detalle.
  if (!policy || policy.kind === 'event') return null

  if (policy.kind === 'cumulative') {
    const base = facts.cumulativeBase?.[achievementId] ?? 0
    const measure = readMeasure(policy.measure, facts.stats)
    return {
      unit: 'total',
      current: Math.max(0, measure - base) % policy.step,
      target: policy.step,
      labelKey: CYCLE_LABEL_KEY.total,
    }
  }

  // T1.f2: el progreso visible no promete un award que la elegibilidad todavía
  // no permite. Un período/racha anterior a la primera ventana elegible vale 0.
  const firstEligible = firstEligibleStart(policy, activationFor(achievementId, facts))

  if (policy.kind === 'period') {
    const start = periodStart(policy.unit, facts.todayLocalDate)
    const maps = buildPeriodMaps(facts)
    return {
      unit: policy.unit,
      current: start < firstEligible ? 0 : periodMeasure(policy, start, maps),
      target: policy.target,
      labelKey: CYCLE_LABEL_KEY[policy.unit],
    }
  }

  const gapDays = policy.unit === 'week' ? 7 : 1
  const dates = runDates(policy, facts)
  const length = currentRunLength(dates, gapDays, facts.todayLocalDate)
  const runs = maximalRuns(dates, gapDays)
  const last = runs[runs.length - 1]
  // El progreso del ciclo usa la misma ventana elegible que los claims (T1.f1/f2)
  // y muestra 0 hacia el próximo bloque cuando el múltiplo es exacto (T1.f6).
  const eligibleLength =
    length === 0 || !last || last.end < firstEligible
      ? 0
      : clipToEligible(last, firstEligible, gapDays).length
  const current = eligibleLength === 0 ? 0 : eligibleLength % policy.blockSize
  return {
    unit: 'run',
    current,
    target: policy.blockSize,
    labelKey: CYCLE_LABEL_KEY[policy.unit],
  }
}

// El evento pr-10kg no tiene barra: se quita su progreso de hito único para que
// la galería y el detalle no la pinten (T10, «sin barra»).
export const withoutEventProgress = <T>(progress: Record<string, T>): Record<string, T> => {
  const filtered = { ...progress }
  for (const [achievementId, policy] of Object.entries(REPEAT_POLICIES)) {
    if (policy.kind === 'event') delete filtered[achievementId]
  }
  return filtered
}

// Progreso del ciclo actual de todos los repetibles (T6 lo pinta en /logros).
export const cycleProgressForAll = (
  facts: ClaimEvaluationFacts,
): Record<string, CycleProgress> => {
  const progress: Record<string, CycleProgress> = {}
  for (const achievementId of Object.keys(REPEAT_POLICIES)) {
    const value = currentCycleProgress(achievementId, facts)
    if (value) progress[achievementId] = value
  }
  return progress
}
