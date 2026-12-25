// F161 T8b: persistencia compacta y tolerante a fallos de la captura de pulso en
// vivo. El formato guarda cubos de 10 s en arrays numéricos (no muestras crudas):
// 12 h ocupan ~100 kB y el volcado cada 30 s pierde como mucho medio minuto.
import {
  startLiveCapture,
  trimLiveCapture,
  type LiveHeartRateBucket,
  type LiveHeartRateCapture,
} from '@/domain/liveHeartRate'
import {
  LIVE_HEART_RATE_CAPTURE_STORAGE_KEY,
  bumpLiveHeartRateCaptureEpoch,
} from '@/lib/liveHeartRateCaptureStorage'

export interface LiveHeartRateCaptureStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const STORAGE_VERSION = 1

interface StoredCapture {
  v: number
  s: string
  b: [number, number, number, number][]
  l?: number
  n?: number
  r?: number
  m?: number
}

const defaultStorage = (): LiveHeartRateCaptureStorage | null => {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

export const getDefaultLiveHeartRateCaptureStorage = (): LiveHeartRateCaptureStorage | null =>
  defaultStorage()

export const encodeLiveHeartRateCapture = (capture: LiveHeartRateCapture): string => {
  const stored: StoredCapture = {
    v: STORAGE_VERSION,
    s: capture.startedAt,
    b: capture.buckets.map((bucket) => [bucket.t, bucket.sum, bucket.count, bucket.max]),
  }
  if (capture.lastT !== null) stored.l = capture.lastT
  if (capture.lastSeq !== null && Number.isFinite(capture.lastSeq)) stored.n = capture.lastSeq
  if (
    capture.lastRawT !== null &&
    Number.isFinite(capture.lastRawT) &&
    capture.lastRawT !== capture.lastT
  ) {
    stored.r = capture.lastRawT
  }
  if (
    capture.maxRawT !== null &&
    Number.isFinite(capture.maxRawT) &&
    capture.maxRawT !== capture.lastRawT
  ) {
    stored.m = capture.maxRawT
  }
  return JSON.stringify(stored)
}

export const decodeLiveHeartRateCapture = (
  raw: string | null | undefined,
): LiveHeartRateCapture | null => {
  if (typeof raw !== 'string' || raw === '') return null
  try {
    const parsed = JSON.parse(raw) as Partial<StoredCapture> | null
    if (!parsed || typeof parsed !== 'object' || parsed.v !== STORAGE_VERSION) return null
    if (typeof parsed.s !== 'string' || !Array.isArray(parsed.b)) return null
    const buckets: LiveHeartRateBucket[] = []
    for (const entry of parsed.b) {
      if (!Array.isArray(entry) || entry.length < 4) continue
      const [t, sum, count, max] = entry
      buckets.push({ t: Number(t), sum: Number(sum), count: Number(count), max: Number(max) })
    }
    const lastT = typeof parsed.l === 'number' && Number.isFinite(parsed.l) ? parsed.l : null
    const lastRawT =
      typeof parsed.r === 'number' && Number.isFinite(parsed.r) ? parsed.r : lastT
    return trimLiveCapture({
      startedAt: parsed.s,
      buckets,
      lastT,
      lastSeq:
        typeof parsed.n === 'number' && Number.isFinite(parsed.n) && parsed.n >= 0
          ? parsed.n
          : null,
      lastRawT,
      maxRawT:
        typeof parsed.m === 'number' && Number.isFinite(parsed.m) ? parsed.m : lastRawT,
    })
  } catch {
    return null
  }
}

export const loadLiveHeartRateCapture = (
  storage: LiveHeartRateCaptureStorage | null,
  startedAt: string,
): LiveHeartRateCapture | null => {
  if (!storage) return null
  try {
    const parsed = decodeLiveHeartRateCapture(storage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY))
    if (!parsed || parsed.startedAt !== startedAt) return null
    return parsed
  } catch {
    return null
  }
}

export const saveLiveHeartRateCapture = (
  storage: LiveHeartRateCaptureStorage | null,
  capture: LiveHeartRateCapture,
): boolean => {
  if (!storage) return false
  const trimmed = trimLiveCapture(capture)
  if (!trimmed) return false
  try {
    storage.setItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY, encodeLiveHeartRateCapture(trimmed))
    return true
  } catch {
    return false
  }
}

export const clearLiveHeartRateCapture = (
  storage: LiveHeartRateCaptureStorage | null,
): void => {
  bumpLiveHeartRateCaptureEpoch()
  if (!storage) return
  try {
    storage.removeItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)
  } catch {
    // Storage bloqueado: se limpia igual la captura en memoria del servicio.
    // La época ya subió y bloquea cualquier volcado tardío.
  }
}

export const newLiveHeartRateCapture = (startedAt: string): LiveHeartRateCapture =>
  startLiveCapture(startedAt)
