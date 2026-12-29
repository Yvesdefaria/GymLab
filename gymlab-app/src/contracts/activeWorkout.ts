// F150 U4/U5: sesión de entreno activa para los guards de sync. Lee la marca
// persistida del store (clave de storage del dispositivo); sin Dexie ni store.
import { STORAGE_KEYS } from './storage'

export const isActiveWorkoutInProgress = (): boolean => {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEYS.activeWorkout)
    if (!raw) return false
    const parsed = JSON.parse(raw) as { state?: { startedAt?: unknown } } | null
    const startedAt = parsed?.state?.startedAt
    return typeof startedAt === 'string' && startedAt !== ''
  } catch {
    return false
  }
}
