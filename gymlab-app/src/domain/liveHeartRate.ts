// F161 T8b (S10, S11): reglas puras del pulso en vivo por Bluetooth. Sin
// plataforma ni UI: normaliza el contrato nativo, acumula muestras en cubos
// compactos de 10 s (tope 12 h) y arma el resumen que se guarda al terminar.
import {
  CURVE_MAX_AVG_GAP_MS,
  CURVE_MIN_SAMPLES,
  MAX_HEART_RATE_POINTS,
  MAX_WORKOUT_HEART_RATE_MS,
  workoutHeartRateWindow,
  type WearableHeartRatePoint,
  type WorkoutHeartRateSummary,
} from './wearables'

export const LIVE_HEART_RATE_SOURCE = 'live:bluetooth'
export const LIVE_SIGNAL_STALE_MS = 10_000
export const LIVE_CURVE_MAX_GAP_MS = 2 * 60_000
export const LIVE_POLL_INTERVAL_MS = 1000
export const LIVE_CAPTURE_BUCKET_MS = 10_000
export const LIVE_CAPTURE_FLUSH_MS = 30_000
export const LIVE_BPM_MIN = 25
export const LIVE_BPM_MAX = 250
// 0..12 h inclusive en cubos de 10 s.
export const LIVE_CAPTURE_MAX_BUCKETS =
  Math.floor(MAX_WORKOUT_HEART_RATE_MS / LIVE_CAPTURE_BUCKET_MS) + 1

export type LiveHeartRateConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'lost'
  | 'noHeartRate'
export type LiveHeartRatePairOutcome =
  | 'paired'
  | 'cancelled'
  | 'notFound'
  | 'bluetoothOff'
  | 'locationOff'
  | 'permissionDenied'
  | 'unsupported'

export interface LiveHeartRateDevice {
  name: string
}

export interface LiveHeartRateStatus {
  supported: boolean
  bluetoothOn: boolean
  permission: boolean
  device: LiveHeartRateDevice | null
  state: LiveHeartRateConnectionState
}

export interface LiveHeartRateSample {
  seq: number
  t: number
  bpm: number
}

export interface LiveHeartRatePairResult {
  result: LiveHeartRatePairOutcome
  device: LiveHeartRateDevice | null
}

export interface LiveHeartRateBucket {
  t: number
  sum: number
  count: number
  max: number
}

export interface LiveHeartRateCapture {
  startedAt: string
  buckets: LiveHeartRateBucket[]
  lastT: number | null
  lastSeq: number | null
  // Hora recibida sin corregir de la última muestra aceptada; junto con lastT
  // mantiene la línea de tiempo monótona aunque el reloj del teléfono retroceda.
  lastRawT: number | null
  // Hora cruda máxima vista: distingue un proceso nativo reiniciado (seq vuelve a 1)
  // de la relectura de muestras viejas después de un retroceso del reloj.
  maxRawT: number | null
}

export interface LiveHeartRateSnapshot {
  statusKnown: boolean
  supported: boolean
  bluetoothOn: boolean
  permission: boolean
  device: LiveHeartRateDevice | null
  state: LiveHeartRateConnectionState
  active: boolean
  bpm: number | null
  stale: boolean
  lastSampleAt: number | null
}

export type LiveHeartRateChipState = 'hidden' | 'connecting' | 'value' | 'noSignal' | 'noHeartRate'

const STATES: readonly LiveHeartRateConnectionState[] = [
  'idle',
  'connecting',
  'connected',
  'lost',
  'noHeartRate',
]

const PAIR_OUTCOMES: readonly LiveHeartRatePairOutcome[] = [
  'paired',
  'cancelled',
  'notFound',
  'bluetoothOff',
  'locationOff',
  'permissionDenied',
  'unsupported',
]

const finiteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const flag = (value: unknown): boolean => value === true || value === 1

const normalizeDevice = (value: unknown): LiveHeartRateDevice | null => {
  if (!value || typeof value !== 'object') return null
  const name = (value as { name?: unknown }).name
  return typeof name === 'string' && name.trim() !== '' ? { name } : null
}

export const normalizeLiveState = (value: unknown): LiveHeartRateConnectionState =>
  typeof value === 'string' && (STATES as readonly string[]).includes(value)
    ? (value as LiveHeartRateConnectionState)
    : 'idle'

export const normalizeLiveStatus = (raw: unknown): LiveHeartRateStatus => {
  const source = (raw ?? {}) as Record<string, unknown>
  return {
    supported: flag(source.supported),
    bluetoothOn: flag(source.bluetoothOn),
    permission: flag(source.permission),
    device: normalizeDevice(source.device),
    state: normalizeLiveState(source.state),
  }
}

export const normalizePairResult = (raw: unknown): LiveHeartRatePairResult => {
  const source = (raw ?? {}) as Record<string, unknown>
  const result =
    typeof source.result === 'string' && (PAIR_OUTCOMES as readonly string[]).includes(source.result)
      ? (source.result as LiveHeartRatePairOutcome)
      : 'unsupported'
  return {
    result,
    device: result === 'paired' ? normalizeDevice(source.device) : null,
  }
}

export const isValidLiveBpm = (bpm: unknown): bpm is number =>
  finiteNumber(bpm) && bpm >= LIVE_BPM_MIN && bpm <= LIVE_BPM_MAX

export const normalizeLiveSamples = (raw: unknown): LiveHeartRateSample[] => {
  if (!Array.isArray(raw)) return []
  const out: LiveHeartRateSample[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const sample = item as Record<string, unknown>
    if (!finiteNumber(sample.seq) || !finiteNumber(sample.t) || !isValidLiveBpm(sample.bpm)) {
      continue
    }
    out.push({ seq: sample.seq, t: sample.t, bpm: sample.bpm })
  }
  return out
}

export const parseLiveStartedAt = (startedAt: string): number | null => {
  const ms = Date.parse(startedAt)
  return Number.isFinite(ms) ? ms : null
}

export const startLiveCapture = (startedAt: string): LiveHeartRateCapture => ({
  startedAt,
  buckets: [],
  lastT: null,
  lastSeq: null,
  lastRawT: null,
  maxRawT: null,
})

// El `seq` nativo manda para ordenar y deduplicar; la hora cruda se mapea a una
// línea de tiempo monótona para que un retroceso del reloj del teléfono no
// descarte muestras ni invente duraciones negativas o minutos no cubiertos.
export const appendLiveSamplesToCapture = (
  capture: LiveHeartRateCapture,
  samples: readonly LiveHeartRateSample[],
): LiveHeartRateCapture => {
  const startMs = parseLiveStartedAt(capture.startedAt)
  if (startMs === null || samples.length === 0) return capture
  const maxT = startMs + MAX_WORKOUT_HEART_RATE_MS
  const ordered = samples
    .filter(
      (sample) =>
        finiteNumber(sample.seq) &&
        finiteNumber(sample.t) &&
        isValidLiveBpm(sample.bpm),
    )
    .sort((a, b) => a.seq - b.seq)
  if (ordered.length === 0) return capture

  const byStart = new Map<number, LiveHeartRateBucket>()
  for (const bucket of capture.buckets) byStart.set(bucket.t, { ...bucket })
  let lastT = finiteNumber(capture.lastT) ? capture.lastT : null
  let lastRawT = capture.lastRawT
  if (!finiteNumber(lastRawT)) lastRawT = lastT
  let maxRawT = finiteNumber(capture.maxRawT) ? capture.maxRawT : lastRawT
  let lastSeq = finiteNumber(capture.lastSeq) ? capture.lastSeq : null
  let previousSeq: number | null = null
  let changed = false
  for (const sample of ordered) {
    if (previousSeq !== null && sample.seq === previousSeq) continue
    previousSeq = sample.seq
    if (lastSeq !== null && sample.seq <= lastSeq) {
      // Un proceso nativo nuevo reinicia el seq en 1: si la hora cruda supera todo
      // lo visto es una muestra nueva; si no, es una repetición vieja.
      if (!(lastT !== null && maxRawT !== null && sample.t > maxRawT)) continue
    }
    let effectiveT: number
    if (lastT === null || lastRawT === null) {
      if (sample.t < startMs) continue
      effectiveT = sample.t
    } else {
      // Si el reloj retrocede (delta negativo) la muestra se ancla al último
      // instante efectivo; las siguientes avanzan con la nueva hora del reloj.
      effectiveT = lastT + Math.max(0, sample.t - lastRawT)
    }
    if (effectiveT > maxT) continue
    const offset = Math.max(0, effectiveT - startMs)
    const bucketT = startMs + Math.floor(offset / LIVE_CAPTURE_BUCKET_MS) * LIVE_CAPTURE_BUCKET_MS
    const current = byStart.get(bucketT)
    if (current) {
      current.sum += sample.bpm
      current.count += 1
      if (sample.bpm > current.max) current.max = sample.bpm
    } else {
      byStart.set(bucketT, { t: bucketT, sum: sample.bpm, count: 1, max: sample.bpm })
    }
    lastT = effectiveT
    lastRawT = sample.t
    maxRawT = maxRawT === null ? sample.t : Math.max(maxRawT, sample.t)
    lastSeq = sample.seq
    changed = true
  }
  if (!changed) return capture

  const buckets = [...byStart.values()]
    .filter(
      (bucket) =>
        finiteNumber(bucket.t) &&
        bucket.t >= startMs &&
        bucket.t <= maxT &&
        finiteNumber(bucket.sum) &&
        finiteNumber(bucket.count) &&
        bucket.count > 0 &&
        finiteNumber(bucket.max),
    )
    .sort((a, b) => a.t - b.t)
  return { startedAt: capture.startedAt, buckets, lastT, lastSeq, lastRawT, maxRawT }
}

const mergeBuckets = (buckets: readonly LiveHeartRateBucket[]): LiveHeartRateBucket[] => {
  const byT = new Map<number, LiveHeartRateBucket>()
  for (const bucket of buckets) {
    if (!bucket || typeof bucket !== 'object') continue
    if (
      !finiteNumber(bucket.t) ||
      !finiteNumber(bucket.sum) ||
      !finiteNumber(bucket.count) ||
      !finiteNumber(bucket.max) ||
      bucket.count <= 0 ||
      bucket.sum < 0 ||
      !isValidLiveBpm(bucket.max)
    ) {
      continue
    }
    const current = byT.get(bucket.t)
    if (current) {
      current.sum += bucket.sum
      current.count += bucket.count
      current.max = Math.max(current.max, bucket.max)
    } else {
      byT.set(bucket.t, { ...bucket })
    }
  }
  return [...byT.values()].sort((a, b) => a.t - b.t)
}

export const trimLiveCapture = (capture: LiveHeartRateCapture): LiveHeartRateCapture | null => {
  const startMs = parseLiveStartedAt(capture.startedAt)
  if (startMs === null) return null
  const maxT = startMs + MAX_WORKOUT_HEART_RATE_MS
  const buckets = mergeBuckets(capture.buckets)
    .filter((bucket) => bucket.t >= startMs && bucket.t <= maxT)
    .slice(0, LIVE_CAPTURE_MAX_BUCKETS)
  const lastBucketT = buckets.length > 0 ? buckets[buckets.length - 1]!.t : null
  let lastT: number | null = null
  if (finiteNumber(capture.lastT)) {
    lastT = Math.max(startMs, capture.lastT)
    if (lastT > maxT) lastT = lastBucketT ?? maxT
    if (lastBucketT !== null && lastT < lastBucketT) lastT = lastBucketT
  } else if (lastBucketT !== null) {
    lastT = lastBucketT
  }
  const lastSeq =
    finiteNumber(capture.lastSeq) && capture.lastSeq >= 0 ? capture.lastSeq : null
  const lastRawT = finiteNumber(capture.lastRawT)
    ? capture.lastRawT
    : lastT !== null
      ? lastT
      : null
  const maxRawT = finiteNumber(capture.maxRawT)
    ? capture.maxRawT
    : lastRawT
  return { startedAt: capture.startedAt, buckets, lastT, lastSeq, lastRawT, maxRawT }
}

const reducePointsPreservingBreaks = (
  points: readonly WearableHeartRatePoint[],
  maxPoints: number,
): WearableHeartRatePoint[] => {
  if (points.length <= maxPoints) return points.map((point) => ({ ...point }))
  if (maxPoints <= 1) {
    const first = { ...points[0]! }
    delete first.breakBefore
    return [first]
  }
  const selected = Array.from({ length: maxPoints }, (_, index) =>
    Math.floor((index * (points.length - 1)) / (maxPoints - 1)),
  )
  const out: WearableHeartRatePoint[] = []
  let previousIndex = -1
  selected.forEach((sourceIndex, position) => {
    const point = { ...points[sourceIndex]! }
    delete point.breakBefore
    if (position > 0) {
      let broke = false
      for (let i = previousIndex + 1; i <= sourceIndex; i += 1) {
        if (points[i]?.breakBefore) {
          broke = true
          break
        }
      }
      if (broke) point.breakBefore = true
    }
    out.push(point)
    previousIndex = sourceIndex
  })
  return out
}

export const buildLiveHeartRateSummary = (
  startedAt: string,
  finishedAt: string | null,
  capture: LiveHeartRateCapture,
): WorkoutHeartRateSummary | null => {
  if (capture.startedAt !== startedAt) return null
  const window = workoutHeartRateWindow({ startedAt, finishedAt })
  if (!window) return null
  const buckets = mergeBuckets(capture.buckets).filter(
    (bucket) => bucket.t >= window.startMs && bucket.t <= window.endMs,
  )
  if (buckets.length === 0) return null

  let totalSum = 0
  let totalCount = 0
  let maxBpm = 0
  const covered = new Set<number>()
  for (const bucket of buckets) {
    totalSum += bucket.sum
    totalCount += bucket.count
    maxBpm = Math.max(maxBpm, bucket.max)
    covered.add(Math.floor((bucket.t - window.startMs) / 60_000))
  }
  if (totalCount === 0) return null

  const rawPoints: WearableHeartRatePoint[] = buckets.map((bucket, index) => {
    const point: WearableHeartRatePoint = {
      t: bucket.t,
      bpm: Math.round(bucket.sum / bucket.count),
    }
    if (index > 0 && bucket.t - buckets[index - 1]!.t > LIVE_CURVE_MAX_GAP_MS) {
      point.breakBefore = true
    }
    return point
  })
  const span = buckets[buckets.length - 1]!.t - buckets[0]!.t
  const averageGap = buckets.length > 1 ? span / (buckets.length - 1) : 0
  const curveKind =
    totalCount >= CURVE_MIN_SAMPLES && averageGap <= CURVE_MAX_AVG_GAP_MS ? 'curve' : 'sparse'

  return {
    source: LIVE_HEART_RATE_SOURCE,
    avgBpm: Math.round(totalSum / totalCount),
    maxBpm,
    sampleCount: totalCount,
    coveredMinutes: covered.size,
    curveKind,
    points: reducePointsPreservingBreaks(rawPoints, MAX_HEART_RATE_POINTS),
  }
}

export const chipStateOf = (
  snapshot: LiveHeartRateSnapshot,
  statusKnown: boolean = snapshot.statusKnown,
): LiveHeartRateChipState => {
  if (!statusKnown || !snapshot.supported || snapshot.device === null) return 'hidden'
  // Sin entreno activo (terminado o descartado) no queda un chip muerto en la cabecera.
  if (!snapshot.active) return 'hidden'
  if (snapshot.state === 'noHeartRate') return 'noHeartRate'
  // «Sin señal» manda sobre «conectando»: pasados 10 s sin muestras se ve «—»
  // aunque el plugin siga reintentando.
  if (snapshot.stale) return 'noSignal'
  if (snapshot.state === 'connecting') return 'connecting'
  if (snapshot.state === 'connected') {
    return snapshot.bpm !== null ? 'value' : 'connecting'
  }
  if (snapshot.state === 'idle') return 'connecting'
  return 'noSignal'
}
