// F161 T8b: clave, época de captura y taker síncrono de pulso en vivo. Módulo
// mínimo (sin dominio ni data) para que el store, el cierre del entreno y el reset
// puedan invalidar/tomar la captura sin arrastrar el chunk de pulso al arranque.
import { STORAGE_KEYS } from '@/contracts/storage'

export const LIVE_HEART_RATE_CAPTURE_STORAGE_KEY = STORAGE_KEYS.liveHeartRateCapture

type LiveCaptureTaker = (startedAt: string) => string | null

let captureEpoch = 0
let captureTaker: LiveCaptureTaker | null = null

export const getLiveHeartRateCaptureEpoch = (): number => captureEpoch

export const bumpLiveHeartRateCaptureEpoch = (): number => {
  captureEpoch += 1
  return captureEpoch
}

// El servicio registra un taker síncrono que devuelve la captura en memoria ya
// codificada (incluye muestras aún no persistidas) y la cierra.
export const registerLiveHeartRateCaptureTaker = (taker: LiveCaptureTaker): (() => void) => {
  captureTaker = taker
  return () => {
    if (captureTaker === taker) captureTaker = null
  }
}

const readStoredRaw = (): string | null => {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage.getItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)
  } catch {
    return null
  }
}

const belongsToSession = (raw: string | null, startedAt: string): boolean => {
  if (!raw) return false
  try {
    const parsed = JSON.parse(raw) as { s?: unknown } | null
    return parsed !== null && typeof parsed === 'object' && parsed.s === startedAt
  } catch {
    return false
  }
}

// Invalida la captura y sube la época: cualquier volcado tardío de un servicio
// viejo queda bloqueado y la clave se elimina.
export const invalidateLiveHeartRateCaptureStorage = (): void => {
  captureEpoch += 1
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY)
    }
  } catch {
    // Storage bloqueado: la época ya invalida escrituras tardías.
  }
}

export const clearLiveHeartRateCaptureStorage = invalidateLiveHeartRateCaptureStorage

// Toma la captura del entreno antes de que el reset/unmount la limpie y la
// devuelve como JSON crudo. Si el servicio está cargado usa su copia en memoria;
// si no, lee la persistida. Solo limpia si la captura pertenece a esta sesión.
export const takeLiveHeartRateCaptureRaw = (startedAt: string): string | null => {
  let raw: string | null = null
  if (captureTaker) {
    try {
      raw = captureTaker(startedAt)
    } catch {
      raw = null
    }
  }
  if (!belongsToSession(raw, startedAt)) {
    const stored = readStoredRaw()
    raw = belongsToSession(stored, startedAt) ? stored : null
  }
  if (!raw) return null
  invalidateLiveHeartRateCaptureStorage()
  return raw
}
