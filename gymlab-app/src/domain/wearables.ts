// Wearables (Fase 161): lógica pura del reloj por Health Connect, sin marcas ni
// plataforma. Los puentes y repositorios viven en data/; acá solo reglas de datos.
import { addLocalDays, parseLocalDate, toLocalDateStr } from './dates'
import type { Workout } from './types'

export const FIRST_SYNC_DAYS = 30
export const REREAD_DAYS = 3
export const MAX_WORKOUT_HEART_RATE_MS = 12 * 60 * 60 * 1000
export const MAX_HEART_RATE_POINTS = 120
export const CURVE_MIN_SAMPLES = 10
export const CURVE_MAX_AVG_GAP_MS = 5 * 60 * 1000

const DAY_MS = 86_400_000

export type WearableStatus = 'unavailable' | 'notConnected' | 'partial' | 'connected'
export type WearableDataType =
  | 'heartRate'
  | 'sleep'
  | 'restingHeartRate'
  | 'exercise'
  | 'calories'
export type WearableOutcome = 'ok' | 'noData' | 'noPermission' | 'error'
export type WearableCurveKind = 'curve' | 'sparse'

export interface WearablePermissions {
  heartRate: boolean
  sleep: boolean
  restingHeartRate: boolean
  exercise: boolean
  calories: boolean
}

export interface WearableHealthStatus {
  available: boolean
  granted: WearablePermissions
}

export interface WearableRange {
  startMs: number
  endMs: number
}

export interface WearableHeartRateSample {
  t: number
  bpm: number
  source: string
}

export interface WearableSleepSession {
  id: string
  startMs: number
  endMs: number
  asleepMinutes: number
  source: string
}

export interface WearableRestingHeartRateRecord {
  t: number
  bpm: number
  source: string
}

export interface WearableExerciseSession {
  id: string
  startMs: number
  endMs: number
  type: string
  title: string | null
  calories: number | null
  source: string
}

export interface WearableHeartRatePoint {
  t: number
  bpm: number
  // F161 T8b: en pulso en vivo marca el primer punto tras un hueco > 2 min.
  breakBefore?: boolean
}

export interface WorkoutHeartRateSummary {
  source: string
  avgBpm: number
  maxBpm: number
  sampleCount: number
  // F161 T8b: minutos distintos de la sesión con al menos una muestra. Opcional
  // para que las filas guardadas antes del campo sigan siendo válidas sin migrar.
  coveredMinutes?: number
  curveKind: WearableCurveKind
  points: WearableHeartRatePoint[]
}

export interface WearableSleepNight {
  localDate: string
  startMs: number
  endMs: number
  asleepMinutes: number
  source: string
}

export interface WearableRestingHeartRateDay {
  localDate: string
  t: number
  bpm: number
  source: string
}

export interface WearableWatchSession {
  id: string
  sessionKey: string
  startMs: number
  endMs: number
  localDate: string
  type: string
  title: string | null
  calories: number | null
  source: string
}

// Filas persistidas (Dexie v27). No llevan uid de sync: son del dispositivo y copia.
export interface WearableDayRecord {
  id: number
  localDate: string
  sleepStartMs: number | null
  sleepEndMs: number | null
  sleepAsleepMinutes: number | null
  sleepSource: string | null
  restingHeartRate: number | null
  restingHeartRateAt: number | null
  restingHeartRateSource: string | null
  updatedAt: string
}

export interface WearableSessionRecord {
  id: number
  externalId: string
  sessionKey: string
  startMs: number
  endMs: number
  localDate: string
  type: string
  title: string | null
  calories: number | null
  source: string
  updatedAt: string
}

export interface WorkoutHeartRateRecord extends WorkoutHeartRateSummary {
  id: number
  workoutUid: string
  updatedAt: string
}

const finiteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const nonEmpty = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

const alphabetic = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

export const statusFromPermissions = (status: WearableHealthStatus): WearableStatus => {
  if (!status.available) return 'unavailable'
  const granted = status.granted
  const total = [
    granted.heartRate,
    granted.sleep,
    granted.restingHeartRate,
    granted.exercise,
    granted.calories,
  ].filter(Boolean).length
  if (total === 0) return 'notConnected'
  return total === 5 ? 'connected' : 'partial'
}

const parseMs = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value === '') return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

// Intervalo real de un entreno terminado, sin tope: lo usa la asociación de un
// entreno del reloj.
const workoutInterval = (workout: {
  startedAt: string
  finishedAt: string | null
}): WearableRange | null => {
  if (workout.finishedAt === null || workout.finishedAt === undefined) return null
  const startMs = parseMs(workout.startedAt)
  const finishMs = parseMs(workout.finishedAt)
  if (startMs === null || finishMs === null || finishMs <= startMs) return null
  return { startMs, endMs: finishMs }
}

// Ventana de lectura de pulso: tope de 12 h para sesiones olvidadas. No limita la
// asociación de un entreno del reloj.
export const workoutHeartRateWindow = (workout: {
  startedAt: string
  finishedAt: string | null
}): WearableRange | null => {
  const interval = workoutInterval(workout)
  if (!interval) return null
  return {
    startMs: interval.startMs,
    endMs: Math.min(interval.endMs, interval.startMs + MAX_WORKOUT_HEART_RATE_MS),
  }
}

const distinctMinutes = (
  samples: readonly { t: number }[],
  windowStartMs: number,
): number => {
  const minutes = new Set<number>()
  for (const sample of samples) {
    minutes.add(Math.floor((sample.t - windowStartMs) / 60_000))
  }
  return minutes.size
}

const pickSourceWithMostSamples = <T extends { source: string; t: number }>(
  samples: readonly T[],
  windowStartMs: number,
): { source: string; samples: T[]; coveredMinutes: number } | null => {
  const bySource = new Map<string, T[]>()
  for (const sample of samples) {
    const source = nonEmpty(sample.source) ?? 'unknown'
    const list = bySource.get(source)
    if (list) list.push(sample)
    else bySource.set(source, [sample])
  }
  let winner: { source: string; samples: T[]; coveredMinutes: number } | null = null
  for (const [source, list] of bySource) {
    const covered = distinctMinutes(list, windowStartMs)
    if (
      winner === null ||
      covered > winner.coveredMinutes ||
      (covered === winner.coveredMinutes &&
        (list.length > winner.samples.length ||
          (list.length === winner.samples.length &&
            alphabetic(source, winner.source) < 0)))
    ) {
      winner = { source, samples: list, coveredMinutes: covered }
    }
  }
  return winner
}

const reducePoints = (
  points: readonly WearableHeartRatePoint[],
  maxPoints: number,
): WearableHeartRatePoint[] => {
  if (points.length <= maxPoints) return points.map((point) => ({ ...point }))
  if (maxPoints <= 1) return [{ ...points[0] }]
  return Array.from({ length: maxPoints }, (_, index) => {
    const sourceIndex = Math.floor((index * (points.length - 1)) / (maxPoints - 1))
    return { ...points[sourceIndex] }
  })
}

export const summarizeWorkoutHeartRate = (
  workout: { startedAt: string; finishedAt: string | null },
  samples: readonly WearableHeartRateSample[],
): WorkoutHeartRateSummary | null => {
  const window = workoutHeartRateWindow(workout)
  if (!window) return null
  const inside = samples.filter(
    (sample) =>
      finiteNumber(sample.t) &&
      finiteNumber(sample.bpm) &&
      sample.bpm > 0 &&
      sample.t >= window.startMs &&
      sample.t <= window.endMs,
  )
  const chosen = pickSourceWithMostSamples(inside, window.startMs)
  if (!chosen) return null

  const ordered = chosen.samples
    .map((sample, index) => ({ sample, index }))
    .sort((a, b) => a.sample.t - b.sample.t || a.index - b.index)
    .map(({ sample }) => ({ t: sample.t, bpm: sample.bpm }))
  const count = ordered.length
  const total = ordered.reduce((sum, point) => sum + point.bpm, 0)
  const maxBpm = ordered.reduce((max, point) => Math.max(max, point.bpm), 0)
  const span = ordered[count - 1]!.t - ordered[0]!.t
  const averageGap = count > 1 ? span / (count - 1) : Number.POSITIVE_INFINITY
  const curveKind: WearableCurveKind =
    count >= CURVE_MIN_SAMPLES && averageGap <= CURVE_MAX_AVG_GAP_MS ? 'curve' : 'sparse'

  return {
    source: chosen.source,
    avgBpm: Math.round(total / count),
    maxBpm,
    sampleCount: count,
    coveredMinutes: chosen.coveredMinutes,
    curveKind,
    points: reducePoints(ordered, MAX_HEART_RATE_POINTS),
  }
}

export const selectSleepByNight = (
  sessions: readonly WearableSleepSession[],
): WearableSleepNight[] => {
  const byNight = new Map<string, WearableSleepNight>()
  for (const session of sessions) {
    const source = nonEmpty(session.source)
    if (!source) continue
    if (
      !finiteNumber(session.startMs) ||
      !finiteNumber(session.endMs) ||
      !finiteNumber(session.asleepMinutes) ||
      session.endMs <= session.startMs ||
      session.asleepMinutes <= 0
    ) {
      continue
    }
    const localDate = toLocalDateStr(new Date(session.endMs))
    const candidate: WearableSleepNight = {
      localDate,
      startMs: session.startMs,
      endMs: session.endMs,
      asleepMinutes: session.asleepMinutes,
      source,
    }
    const current = byNight.get(localDate)
    const wins =
      current === undefined ||
      candidate.asleepMinutes > current.asleepMinutes ||
      (candidate.asleepMinutes === current.asleepMinutes &&
        alphabetic(candidate.source, current.source) < 0)
    if (wins) byNight.set(localDate, candidate)
  }
  return [...byNight.values()].sort((a, b) => alphabetic(a.localDate, b.localDate))
}

export const selectRestingHeartRateByDay = (
  records: readonly WearableRestingHeartRateRecord[],
): WearableRestingHeartRateDay[] => {
  const byDay = new Map<string, WearableRestingHeartRateDay>()
  for (const record of records) {
    const source = nonEmpty(record.source)
    if (!source) continue
    if (!finiteNumber(record.t) || !finiteNumber(record.bpm) || record.bpm <= 0) continue
    const localDate = toLocalDateStr(new Date(record.t))
    const candidate: WearableRestingHeartRateDay = {
      localDate,
      t: record.t,
      bpm: record.bpm,
      source,
    }
    const current = byDay.get(localDate)
    const wins =
      current === undefined ||
      candidate.t > current.t ||
      (candidate.t === current.t && alphabetic(candidate.source, current.source) < 0)
    if (wins) byDay.set(localDate, candidate)
  }
  return [...byDay.values()].sort((a, b) => alphabetic(a.localDate, b.localDate))
}

const normalizeSessionSource = (source: unknown): string => nonEmpty(source) ?? 'unknown'

export const normalizeWatchSessions = (
  sessions: readonly WearableExerciseSession[],
): WearableWatchSession[] => {
  const byKey = new Map<string, WearableWatchSession>()
  for (const session of sessions) {
    if (!finiteNumber(session.startMs) || !finiteNumber(session.endMs)) continue
    if (session.endMs <= session.startMs) continue
    const id = nonEmpty(session.id)
    if (!id) continue
    const source = normalizeSessionSource(session.source)
    const sessionKey = `${source}:${id}`
    const calories =
      finiteNumber(session.calories) && session.calories >= 0 ? session.calories : null
    const normalized: WearableWatchSession = {
      id,
      sessionKey,
      startMs: session.startMs,
      endMs: session.endMs,
      localDate: toLocalDateStr(new Date(session.startMs)),
      type: nonEmpty(session.type) ?? 'other',
      title: typeof session.title === 'string' ? session.title : null,
      calories,
      source,
    }
    const previous = byKey.get(sessionKey)
    if (!previous || normalized.endMs >= previous.endMs) byKey.set(sessionKey, normalized)
  }
  return [...byKey.values()].sort(
    (a, b) => a.startMs - b.startMs || alphabetic(a.sessionKey, b.sessionKey),
  )
}

const rangeOf = (startMs: number, endMs: number): WearableRange | null =>
  finiteNumber(startMs) && finiteNumber(endMs) && endMs > startMs ? { startMs, endMs } : null

export const overlapRatio = (a: WearableRange, b: WearableRange): number => {
  const shortest = Math.min(a.endMs - a.startMs, b.endMs - b.startMs)
  if (shortest <= 0) return 0
  const overlap = Math.max(0, Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs))
  return overlap / shortest
}

const watchWindow = (session: {
  startMs: number
  endMs: number
}): WearableRange | null => rangeOf(session.startMs, session.endMs)

const associatedCandidates = (
  workout: { startedAt: string; finishedAt: string | null },
  sessions: readonly WearableWatchSession[],
): WearableWatchSession[] => {
  const window = workoutInterval(workout)
  if (!window) return []
  return sessions.filter((session) => {
    const other = watchWindow(session)
    return other !== null && overlapRatio(window, other) >= 0.5
  })
}

const pickAssociated = (
  candidates: readonly WearableWatchSession[],
  workout: { startedAt: string; finishedAt: string | null },
): WearableWatchSession | null => {
  const window = workoutInterval(workout)
  if (!window || candidates.length === 0) return null
  return candidates.reduce((best, candidate) => {
    const candidateRatio = overlapRatio(window, watchWindow(candidate)!)
    const bestRatio = overlapRatio(window, watchWindow(best)!)
    if (candidateRatio !== bestRatio) return candidateRatio > bestRatio ? candidate : best
    if (candidate.source !== best.source) {
      return alphabetic(candidate.source, best.source) < 0 ? candidate : best
    }
    if (candidate.startMs !== best.startMs) return candidate.startMs < best.startMs ? candidate : best
    return alphabetic(candidate.sessionKey, best.sessionKey) < 0 ? candidate : best
  })
}

export const watchSessionForWorkout = (
  workout: { startedAt: string; finishedAt: string | null },
  sessions: readonly WearableWatchSession[],
): WearableWatchSession | null => pickAssociated(associatedCandidates(workout, sessions), workout)

export const watchCaloriesForWorkout = (
  workout: { startedAt: string; finishedAt: string | null },
  sessions: readonly WearableWatchSession[],
): number | null => watchSessionForWorkout(workout, sessions)?.calories ?? null

export const isWatchSessionAssociated = (
  session: Pick<WearableWatchSession, 'startMs' | 'endMs'>,
  workouts: readonly { startedAt: string; finishedAt: string | null }[],
): boolean => {
  const other = watchWindow(session)
  if (!other) return false
  return workouts.some((workout) => {
    const window = workoutInterval(workout)
    return window !== null && overlapRatio(window, other) >= 0.5
  })
}

const watchSessionPriority = (a: WearableWatchSession, b: WearableWatchSession): number => {
  const aCalories = a.calories !== null ? 1 : 0
  const bCalories = b.calories !== null ? 1 : 0
  if (aCalories !== bCalories) return bCalories - aCalories
  if (a.source !== b.source) return alphabetic(a.source, b.source)
  if (a.startMs !== b.startMs) return a.startMs - b.startMs
  return alphabetic(a.sessionKey, b.sessionKey)
}

// Mismo entreno escrito por varias apps (solape >= 50 % del más corto, orígenes
// distintos): se lista una sola vez; gana el que trae calorías y, en empate, el
// paquete alfabéticamente menor. Cada grupo admite un entreno por origen y se arma
// desde el mayor solape, así dos entrenos separados de una app nunca se funden a
// través de otra. Solo afecta la vista, no las filas guardadas.
const dedupeWatchSessions = (
  sessions: readonly WearableWatchSession[],
): WearableWatchSession[] => {
  const ordered = [...sessions].sort(watchSessionPriority)
  const pairs: { a: WearableWatchSession; b: WearableWatchSession; ratio: number }[] = []
  ordered.forEach((a, index) => {
    const window = watchWindow(a)
    if (!window) return
    for (const b of ordered.slice(index + 1)) {
      const other = watchWindow(b)
      if (!other || a.source === b.source) continue
      const ratio = overlapRatio(window, other)
      if (ratio >= 0.5) pairs.push({ a, b, ratio })
    }
  })
  // sort es estable: a igual solape decide el orden de prioridad, no el de llegada.
  pairs.sort((first, second) => second.ratio - first.ratio)

  const groupOf = new Map(ordered.map((session) => [session, [session]]))
  for (const { a, b } of pairs) {
    const groupA = groupOf.get(a)!
    const groupB = groupOf.get(b)!
    const sharesSource = groupA.some((x) => groupB.some((y) => x.source === y.source))
    if (groupA === groupB || sharesSource) continue
    const merged = [...groupA, ...groupB]
    for (const session of merged) groupOf.set(session, merged)
  }
  return [...new Set(groupOf.values())].map((group) => [...group].sort(watchSessionPriority)[0]!)
}

export const unmatchedWatchSessions = (
  sessions: readonly WearableWatchSession[],
  workouts: readonly { startedAt: string; finishedAt: string | null }[],
): WearableWatchSession[] =>
  dedupeWatchSessions(
    sessions.filter((session) => !isWatchSessionAssociated(session, workouts)),
  ).sort((a, b) => b.startMs - a.startMs || alphabetic(a.sessionKey, b.sessionKey))

export const labelForSource = (labels: Record<string, string>, source: string): string =>
  nonEmpty(labels[source]) ?? source

// F161 T8b: comparación/validación de resúmenes de pulso; el módulo mínimo vive
// en heartRateQuality para no arrastrar este archivo al bundle de arranque desde
// la importación de copias. Se re-exporta para conservar la API histórica.
export {
  compareHeartRateQuality,
  coveredMinutesOf,
  sanitizeWorkoutHeartRateRow,
} from './heartRateQuality'

export interface WearableSyncRange extends WearableRange {
  kind: 'first' | 'incremental'
}

export const nextSyncRange = (
  lastSyncAt: string | number | null | undefined,
  nowMs: number,
): WearableSyncRange => {
  const lastMs =
    typeof lastSyncAt === 'number'
      ? finiteNumber(lastSyncAt) && lastSyncAt > 0
        ? lastSyncAt
        : null
      : parseMs(lastSyncAt)
  if (lastMs === null || lastMs <= 0) {
    const today = toLocalDateStr(new Date(nowMs))
    const firstDay = addLocalDays(today, -(FIRST_SYNC_DAYS - 1))
    return {
      startMs: parseLocalDate(firstDay).getTime(),
      endMs: nowMs,
      kind: 'first',
    }
  }
  const anchor = Math.min(lastMs, nowMs)
  return {
    startMs: anchor - REREAD_DAYS * DAY_MS,
    endMs: nowMs,
    kind: 'incremental',
  }
}

export const watchSessionFromRecord = (record: WearableSessionRecord): WearableWatchSession => ({
  id: record.externalId,
  sessionKey: record.sessionKey,
  startMs: record.startMs,
  endMs: record.endMs,
  localDate: record.localDate,
  type: record.type,
  title: record.title,
  calories: record.calories,
  source: record.source,
})

export interface WearableOverviewWatchSession extends WearableWatchSession {
  sourceLabel: string
}

export interface WearableOverviewSession {
  workout: Workout
  heartRate: WorkoutHeartRateRecord
  sourceLabel: string
  watchCalories: number | null
  watchSession: WearableOverviewWatchSession | null
}

export interface WearableOverviewSleep {
  localDate: string
  startMs: number | null
  endMs: number | null
  asleepMinutes: number
  source: string
  sourceLabel: string
}

export interface WearableOverviewRestingHr {
  localDate: string
  t: number | null
  bpm: number
  source: string
  sourceLabel: string
}

export interface WearablesOverviewData {
  latestSession: WearableOverviewSession | null
  lastSleep: WearableOverviewSleep | null
  restingHeartRate: WearableOverviewRestingHr | null
  unmatchedWatchSessions: WearableOverviewWatchSession[]
  sourceLabel: string | null
  lastUpdatedAt: string | null
}

export interface WearablesOverviewInput {
  workouts: readonly Workout[]
  heartRates: readonly WorkoutHeartRateRecord[]
  days: readonly WearableDayRecord[]
  sessions: readonly WearableSessionRecord[]
  labels: Record<string, string>
  lastUpdatedAt: string | null
}

export const buildWearablesOverview = (input: WearablesOverviewInput): WearablesOverviewData => {
  const labels = input.labels
  const sessions = input.sessions.map(watchSessionFromRecord)
  const hrByWorkout = new Map(input.heartRates.map((row) => [row.workoutUid, row]))

  let latestWorkout: Workout | null = null
  let latestFinishedMs = -Infinity
  for (const workout of input.workouts) {
    if (!workout.finishedAt || !workout.uid) continue
    if (!hrByWorkout.has(workout.uid)) continue
    const finishedMs = parseMs(workout.finishedAt)
    if (finishedMs === null) continue
    if (finishedMs > latestFinishedMs) {
      latestWorkout = workout
      latestFinishedMs = finishedMs
    }
  }
  let latestSession: WearableOverviewSession | null = null
  if (latestWorkout) {
    const heartRate = hrByWorkout.get(latestWorkout.uid!)!
    const watch = watchSessionForWorkout(latestWorkout, sessions)
    const sourceLabel = labelForSource(labels, heartRate.source)
    latestSession = {
      workout: latestWorkout,
      heartRate,
      sourceLabel,
      watchCalories: watch?.calories ?? null,
      watchSession: watch
        ? { ...watch, sourceLabel: labelForSource(labels, watch.source) }
        : null,
    }
  }

  let lastSleepDay: WearableDayRecord | null = null
  let restingDay: WearableDayRecord | null = null
  for (const day of input.days) {
    if (
      day.sleepAsleepMinutes !== null &&
      day.sleepSource !== null &&
      (lastSleepDay === null || day.localDate > lastSleepDay.localDate)
    ) {
      lastSleepDay = day
    }
    if (
      day.restingHeartRate !== null &&
      day.restingHeartRateSource !== null &&
      (restingDay === null || day.localDate > restingDay.localDate)
    ) {
      restingDay = day
    }
  }
  const lastSleep: WearableOverviewSleep | null = lastSleepDay
    ? {
        localDate: lastSleepDay.localDate,
        startMs: lastSleepDay.sleepStartMs,
        endMs: lastSleepDay.sleepEndMs,
        asleepMinutes: lastSleepDay.sleepAsleepMinutes!,
        source: lastSleepDay.sleepSource!,
        sourceLabel: labelForSource(labels, lastSleepDay.sleepSource!),
      }
    : null
  const restingHeartRate: WearableOverviewRestingHr | null = restingDay
    ? {
        localDate: restingDay.localDate,
        t: restingDay.restingHeartRateAt,
        bpm: restingDay.restingHeartRate!,
        source: restingDay.restingHeartRateSource!,
        sourceLabel: labelForSource(labels, restingDay.restingHeartRateSource!),
      }
    : null

  const unmatched = unmatchedWatchSessions(sessions, input.workouts).map(
    (session) => ({ ...session, sourceLabel: labelForSource(labels, session.source) }),
  )

  return {
    latestSession,
    lastSleep,
    restingHeartRate,
    unmatchedWatchSessions: unmatched,
    sourceLabel:
      latestSession?.sourceLabel ??
      lastSleep?.sourceLabel ??
      restingHeartRate?.sourceLabel ??
      unmatched[0]?.sourceLabel ??
      null,
    lastUpdatedAt: input.lastUpdatedAt,
  }
}
