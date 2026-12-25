// F161 T8b: guarda el pulso en vivo al terminar el entreno, después de que la
// transacción del workout tuvo éxito. Nunca lanza ni bloquea el guardado del entreno.
import { wearableRepo } from '@/data/repositories/facades/wearables'
import { workoutRepo } from '@/data/repositories/facades/workouts'
import { buildLiveHeartRateSummary, type LiveHeartRateCapture } from '@/domain/liveHeartRate'
import { clearLiveHeartRateCaptureStorage } from '@/lib/liveHeartRateCaptureStorage'
import {
  clearLiveHeartRateCapture,
  decodeLiveHeartRateCapture,
  getDefaultLiveHeartRateCaptureStorage,
  loadLiveHeartRateCapture,
  type LiveHeartRateCaptureStorage,
} from './liveHeartRateCapture'
import { liveHeartRateService } from './liveHeartRateService'

export interface CompleteLiveHeartRateOptions {
  storage?: LiveHeartRateCaptureStorage | null
  // Inyección para tests: evita tocar el servicio singleton.
  fromService?: LiveHeartRateCapture | null
  // Captura ya tomada de forma síncrona antes del reset/unmount (camino real).
  captureRaw?: string | null
}

const persistSummary = async (
  workoutId: number,
  capture: LiveHeartRateCapture,
): Promise<void> => {
  try {
    const workout = await workoutRepo.getById(workoutId)
    if (!workout?.uid || !workout.finishedAt) return
    if (capture.startedAt !== workout.startedAt) return
    const summary = buildLiveHeartRateSummary(workout.startedAt, workout.finishedAt, capture)
    if (!summary) return
    await wearableRepo.upsertHeartRates([{ workoutUid: workout.uid, ...summary }])
  } catch {
    // Un fallo de storage, Dexie o Bluetooth nunca puede fallar el entreno guardado.
  }
}

export const completeLiveHeartRateWorkout = async (
  workoutId: number,
  options: CompleteLiveHeartRateOptions = {},
): Promise<void> => {
  // Camino diferido normal: la captura ya se tomó antes del reset y no se toca
  // storage/servicio para no pisar una sesión nueva que haya empezado.
  if (options.captureRaw !== undefined) {
    if (!options.captureRaw) return
    const capture = decodeLiveHeartRateCapture(options.captureRaw)
    if (!capture) return
    await persistSummary(workoutId, capture)
    return
  }

  const storage =
    options.storage !== undefined ? options.storage : getDefaultLiveHeartRateCaptureStorage()
  const serviceCapture =
    options.fromService !== undefined
      ? options.fromService
      : liveHeartRateService.finishWorkout()
  try {
    const workout = await workoutRepo.getById(workoutId)
    if (!workout?.uid || !workout.finishedAt) return
    const matching =
      serviceCapture && serviceCapture.startedAt === workout.startedAt
        ? serviceCapture
        : null
    const capture = matching ?? loadLiveHeartRateCapture(storage, workout.startedAt)
    if (!capture || capture.startedAt !== workout.startedAt) return
    await persistSummary(workoutId, capture)
  } finally {
    clearLiveHeartRateCapture(storage)
    clearLiveHeartRateCaptureStorage()
  }
}
