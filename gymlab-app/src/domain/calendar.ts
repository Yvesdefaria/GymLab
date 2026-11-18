// Construcción de rejillas de calendario, progreso del programa activo y estimación de duración de sesiones.
import type { ActiveProgram, Workout } from './types'
import { addLocalDays, toLocalDateStr, weekdayOf } from './dates'
import { workoutDurationMin } from './workouts'
import { volumeOf, type VolumeByWorkout } from './volume'

export type CalendarDayStatus = 'rest' | 'scheduled' | 'done' | 'done-scheduled'

export interface CalendarDay {
  date: string
  status: CalendarDayStatus
  routineDayIndex: number | null
}

// Fecha local de un entreno con el mismo fallback en todo el módulo (localDate → finishedAt → startedAt).
// localDate es obligatorio al guardar, pero los datos legacy pueden no tenerlo.
interface DatedWorkout {
  localDate?: string
  startedAt: string
  finishedAt?: string | null
}

const workoutLocalDate = (w: DatedWorkout): string | null =>
  w.localDate
    ? w.localDate.slice(0, 10)
    : w.finishedAt
      ? toLocalDateStr(new Date(w.finishedAt))
      : w.startedAt
        ? toLocalDateStr(new Date(w.startedAt))
        : null

// F132.2 — volumen por fecha local para la intensidad del calendario circular.
// Suma sesiones del mismo día y usa la misma resolución de fecha que trainedLocalDates.
export const volumeByLocalDate = (
  workouts: Pick<Workout, 'id' | 'localDate' | 'startedAt' | 'finishedAt'>[],
  volumes: VolumeByWorkout,
): Map<string, number> => {
  const map = new Map<string, number>()
  for (const w of workouts) {
    const date = workoutLocalDate(w)
    if (!date) continue
    map.set(date, (map.get(date) ?? 0) + volumeOf(w, volumes))
  }
  return map
}

// Fechas locales (YYYY-MM-DD) con entrenamiento realizado, para marcar días completados en el calendario.
export const trainedLocalDates = (workouts: Pick<Workout, 'localDate' | 'startedAt' | 'finishedAt'>[]): Set<string> => {
  const set = new Set<string>()
  for (const w of workouts) {
    const date = workoutLocalDate(w)
    if (date) set.add(date)
  }
  return set
}

/** Maps calendar weekday → next routine dayIndex in cycle based on program.weekdays order */
export const scheduledDayIndex = (program: ActiveProgram, dateStr: string): number | null => {
  const wd = weekdayOf(dateStr)
  const pos = program.weekdays.indexOf(wd)
  if (pos < 0) return null
  return pos
}

const buildCalendarDay = (
  date: string,
  trained: Set<string>,
  program: ActiveProgram | null,
  daysCount: number
): CalendarDay => {
  const done = trained.has(date)
  let routineDayIndex: number | null = null
  let scheduled = false
  // Un día está planificado si el programa asigna rutina a ese día de la semana.
  if (program && daysCount > 0) {
    const pos = scheduledDayIndex(program, date)
    if (pos !== null) {
      scheduled = true
      routineDayIndex = pos % daysCount
    }
  }
  let status: CalendarDayStatus = 'rest'
  if (done && scheduled) status = 'done-scheduled'
  else if (done) status = 'done'
  else if (scheduled) status = 'scheduled'
  return { date, status, routineDayIndex }
}

export const buildMonthGrid = (
  year: number,
  month: number,
  trained: Set<string>,
  program: ActiveProgram | null,
  daysCount: number
): CalendarDay[] => {
  // Rejilla de un mes completo (del día 1 al último día del mes).
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const result: CalendarDay[] = []
  for (let d = 1; d <= daysInMonth; d++) {
    result.push(
      buildCalendarDay(toLocalDateStr(new Date(year, month, d)), trained, program, daysCount)
    )
  }
  return result
}

/** Week from Monday to Sunday (semana vigente) containing the anchor date. */
export const buildWeekGrid = (
  anchor: Date,
  trained: Set<string>,
  program: ActiveProgram | null,
  daysCount: number
): CalendarDay[] => {
  const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const result: CalendarDay[] = []
  for (let i = 0; i < 7; i++) {
    const date = new Date(monday)
    date.setDate(monday.getDate() + i)
    result.push(buildCalendarDay(toLocalDateStr(date), trained, program, daysCount))
  }
  return result
}

// F155.5 — heatmap anual: 53 semanas (lunes→domingo) con los minutos entrenados por día.
// La intensidad sale de cuartiles sobre los días activos de la ventana: sin umbrales
// absolutos inventados. Con menos de 4 días activos no hay cuartiles (nivel 2 parejo).
export type HeatmapLevel = 0 | 1 | 2 | 3 | 4

export interface HeatmapDay {
  date: string
  minutes: number
  level: HeatmapLevel
  future: boolean
}

export interface YearHeatmap {
  weeks: HeatmapDay[][]
  activeDays: number
  totalMinutes: number
  thresholds: { q25: number; q50: number; q75: number } | null
}

export const HEATMAP_DAYS = 365

const quantile = (sorted: readonly number[], p: number): number =>
  sorted[Math.floor(p * (sorted.length - 1))] ?? 0

export const buildYearHeatmap = (
  workouts: readonly DatedWorkout[],
  today: string,
): YearHeatmap => {
  const windowStart = addLocalDays(today, -(HEATMAP_DAYS - 1))
  const minutesByDate = new Map<string, number>()
  for (const w of workouts) {
    const date = workoutLocalDate(w)
    if (!date || date < windowStart || date > today) continue
    const minutes = workoutDurationMin({ startedAt: w.startedAt, finishedAt: w.finishedAt ?? null })
    if (minutes == null) continue
    minutesByDate.set(date, (minutesByDate.get(date) ?? 0) + minutes)
  }

  const pad = (weekdayOf(windowStart) + 6) % 7
  const firstMonday = addLocalDays(windowStart, -pad)
  const tail = 6 - ((weekdayOf(today) + 6) % 7)
  const days: HeatmapDay[] = []
  for (let offset = 0; offset < pad + HEATMAP_DAYS + tail; offset++) {
    const date = addLocalDays(firstMonday, offset)
    const future = date > today
    days.push({ date, minutes: future ? 0 : (minutesByDate.get(date) ?? 0), level: 0, future })
  }

  const activeMinutes = days
    .filter((day) => day.minutes > 0)
    .map((day) => day.minutes)
    .sort((a, b) => a - b)
  const thresholds =
    activeMinutes.length >= 4
      ? {
          q25: quantile(activeMinutes, 0.25),
          q50: quantile(activeMinutes, 0.5),
          q75: quantile(activeMinutes, 0.75),
        }
      : null

  const levelFor = (minutes: number): HeatmapLevel => {
    if (minutes <= 0) return 0
    if (!thresholds) return 2
    if (minutes <= thresholds.q25) return 1
    if (minutes <= thresholds.q50) return 2
    if (minutes <= thresholds.q75) return 3
    return 4
  }

  const leveled = days.map((day) => (day.future ? day : { ...day, level: levelFor(day.minutes) }))
  const weeks: HeatmapDay[][] = []
  for (let index = 0; index < leveled.length; index += 7) {
    weeks.push(leveled.slice(index, index + 7))
  }

  return {
    weeks,
    activeDays: activeMinutes.length,
    totalMinutes: activeMinutes.reduce((sum, minutes) => sum + minutes, 0),
    thresholds,
  }
}

// Estimación en minutos: tiempo de series (set + descanso) más un margen por cambio de ejercicio.
export const estimateWorkoutMinutes = (
  items: { targetSets: number; restSec: number }[],
  secondsPerSet = 45
): number => {
  const totalSets = items.reduce((acc, it) => acc + it.targetSets, 0)
  const totalSec = items.reduce((acc, it) => acc + it.targetSets * (secondsPerSet + it.restSec), 0)
  return Math.max(1, Math.round(totalSec / 60) + totalSets)
}

// % de días planificados del programa completados en una ventana móvil que termina hoy.
// F136.6: antes recorría desde `startDate` con un tope de 56 días, así que el anillo
// medía las primeras 8 semanas del programa y quedaba congelado desde la semana 9.
export const programProgressPct = (
  trainedDates: string[],
  program: ActiveProgram | null,
  daysCount: number,
  windowDays = 28,
  today = toLocalDateStr()
): number => {
  if (!program || daysCount <= 0 || windowDays <= 0) return 0
  const windowStart = addLocalDays(today, -(windowDays - 1))
  // Si el programa arrancó dentro de la ventana, se evalúa desde su inicio y no antes.
  let cursor = program.startDate > windowStart ? program.startDate : windowStart
  const trained = new Set(trainedDates)
  let scheduled = 0
  let done = 0
  while (cursor <= today) {
    if (scheduledDayIndex(program, cursor) !== null) {
      scheduled++
      if (trained.has(cursor)) done++
    }
    cursor = addLocalDays(cursor, 1)
  }
  if (scheduled === 0) return 0
  return Math.min(100, Math.round((done / scheduled) * 100))
}
