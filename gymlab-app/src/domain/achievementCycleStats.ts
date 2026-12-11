// Agrupaciones puras del histórico para las medidas de ciclo de logros:
// volumen por semana, pasos por día/semana/mes y runs de fechas consecutivas.
// No conoce logros, Dexie ni React; solo fechas locales y series completadas.
import { diffLocalDays, weekStartKey } from './dates'
import { buildVolumeByWorkout, volumeOf } from './volume'
import { workoutDurationMin } from './workouts'
import type { DailyStepsEntry, MealEntry, Workout, WorkoutSet } from './types'

export interface DateRun {
  start: string
  end: string
  length: number
}

const sortedUnique = (dates: string[]): string[] => [...new Set(dates)].sort()

export const volumeByWeek = (
  workouts: Workout[],
  completedSets: WorkoutSet[],
): Map<string, number> => {
  const volumes = buildVolumeByWorkout(completedSets)
  const byWeek = new Map<string, number>()
  for (const workout of workouts) {
    const key = weekStartKey(workout.localDate)
    byWeek.set(key, (byWeek.get(key) ?? 0) + volumeOf(workout, volumes))
  }
  return byWeek
}

// Una fila por día es el contrato de `dailySteps` (upsert con última escritura
// gana): ante filas duplicadas gana la de id mayor, nunca la suma (T1.f3).
export const stepsByDay = (stepDays: DailyStepsEntry[]): Map<string, number> => {
  const latest = new Map<string, DailyStepsEntry>()
  for (const day of stepDays) {
    const current = latest.get(day.localDate)
    if (!current || day.id >= current.id) latest.set(day.localDate, day)
  }
  const byDay = new Map<string, number>()
  for (const [date, day] of latest) byDay.set(date, day.steps)
  return byDay
}

export const stepsByWeek = (stepDays: DailyStepsEntry[]): Map<string, number> => {
  const byWeek = new Map<string, number>()
  for (const [date, steps] of stepsByDay(stepDays)) {
    const key = weekStartKey(date)
    byWeek.set(key, (byWeek.get(key) ?? 0) + steps)
  }
  return byWeek
}

export const stepsByMonth = (stepDays: DailyStepsEntry[]): Map<string, number> => {
  const byMonth = new Map<string, number>()
  for (const [date, steps] of stepsByDay(stepDays)) {
    const key = date.slice(0, 7)
    byMonth.set(key, (byMonth.get(key) ?? 0) + steps)
  }
  return byMonth
}

export const qualifyingWeekStarts = (workouts: Workout[]): string[] =>
  sortedUnique(workouts.map((workout) => weekStartKey(workout.localDate)))

export const qualifyingMealDates = (meals: MealEntry[]): string[] =>
  sortedUnique(meals.map((meal) => meal.localDate))

// Sesión finalizada más larga de cada día (minutos); las en curso no cuentan.
export const longestSessionByDay = (workouts: Workout[]): Map<string, number> => {
  const byDay = new Map<string, number>()
  for (const workout of workouts) {
    const minutes = workoutDurationMin(workout)
    if (minutes === null) continue
    if (minutes > (byDay.get(workout.localDate) ?? 0)) byDay.set(workout.localDate, minutes)
  }
  return byDay
}

export const qualifyingWorkoutDates = (workouts: Workout[]): string[] =>
  sortedUnique(workouts.map((workout) => workout.localDate))

// Semanas (lunes) con al menos `minSessions` sesiones: racha-4 usa un umbral
// fijo de 3+ por decisión de producto, no el objetivo semanal del plan.
export const qualifyingBusyWeekStarts = (workouts: Workout[], minSessions: number): string[] => {
  const byWeek = new Map<string, number>()
  for (const workout of workouts) {
    const key = weekStartKey(workout.localDate)
    byWeek.set(key, (byWeek.get(key) ?? 0) + 1)
  }
  return [...byWeek].filter(([, count]) => count >= minSessions).map(([week]) => week).sort()
}

// Series con carga externa: sin calentamiento y con peso > 0 (el peso corporal
// se registra como 0 kg; decisión de producto para pr-10kg).
const isLoadedSet = (set: WorkoutSet): boolean => !set.isWarmup && (set.weightKg ?? 0) > 0

export const peakWeightByExercise = (sets: WorkoutSet[]): Map<number, number> => {
  const peaks = new Map<number, number>()
  for (const set of sets) {
    if (!isLoadedSet(set)) continue
    if (set.weightKg > (peaks.get(set.exerciseId) ?? 0)) peaks.set(set.exerciseId, set.weightKg)
  }
  return peaks
}

// Primer peso cargado de cada ejercicio, en orden cronológico (desempate por número de serie).
export const firstWeightByExercise = (sets: WorkoutSet[]): Map<number, number> => {
  const ordered = sets
    .filter(isLoadedSet)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.setNumber - b.setNumber)
  const firsts = new Map<number, number>()
  for (const set of ordered) if (!firsts.has(set.exerciseId)) firsts.set(set.exerciseId, set.weightKg)
  return firsts
}

// Proteína total por día: suma todas las comidas de la misma fecha local.
export const proteinByDay = (meals: MealEntry[]): Map<string, number> => {
  const byDay = new Map<string, number>()
  for (const meal of meals) {
    const protein = meal.items.reduce((sum, item) => sum + (item.proteinG || 0), 0)
    byDay.set(meal.localDate, (byDay.get(meal.localDate) ?? 0) + protein)
  }
  return byDay
}

// Días que alcanzan la meta de pasos, con la última escritura del día (T1.f3).
export const qualifyingStepDates = (stepDays: DailyStepsEntry[], minSteps: number): string[] =>
  [...stepsByDay(stepDays)]
    .filter(([, steps]) => steps >= minSteps)
    .map(([date]) => date)
    .sort()

// Runs maximales de fechas separadas exactamente por `gapDays` (7 semanas, 1 día).
export const maximalRuns = (dates: string[], gapDays: number): DateRun[] => {
  const sorted = sortedUnique(dates)
  if (sorted.length === 0) return []

  const runs: DateRun[] = []
  let start = sorted[0]!
  let previous = sorted[0]!
  let length = 1

  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i]!
    if (diffLocalDays(previous, current) === gapDays) {
      length++
    } else {
      runs.push({ start, end: previous, length })
      start = current
      length = 1
    }
    previous = current
  }
  runs.push({ start, end: previous, length })
  return runs
}

// Longitud del run que sigue vigente hoy (o la semana anterior, si la actual aún no cerró).
// En runs semanales la referencia es el lunes de la semana en curso: martes a domingo
// siguen contando la semana anterior mientras la actual está abierta.
export const currentRunLength = (dates: string[], gapDays: number, today: string): number => {
  const runs = maximalRuns(dates, gapDays)
  const last = runs[runs.length - 1]
  if (!last) return 0
  const reference = gapDays === 7 ? weekStartKey(today) : today
  return diffLocalDays(last.end, reference) <= gapDays ? last.length : 0
}
