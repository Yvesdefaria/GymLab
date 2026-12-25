// Hook que persiste la sesión activa del store como workout completado y la reinicia.
import { useCallback } from 'react'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { guardUserDataWrite, markExemptWorkoutSaved } from '@/data/readOnlyGuard'
import {
  saveWorkoutSession,
  type SaveWorkoutSessionResult,
  type WorkoutSessionSnapshot,
} from '@/data/workoutSession'
import { takeLiveHeartRateCaptureRaw } from '@/lib/liveHeartRateCaptureStorage'
import { waitAtMost } from '@/lib/waitAtMost'
import type { PRRecord } from '@/domain/types'

// Espera máxima al chunk diferido de guardado de pulso; si no carga, el resumen
// del entreno aparece igual y el guardado sigue en segundo plano cuando resuelva.
export const LIVE_HEART_RATE_SAVE_WAIT_MS = 400

// Guarda la sesión en curso (series y PRs detectados) y resetea el store si había ejercicios.
export const useFinishWorkout = (existingPRs: readonly PRRecord[]) => {
  const reset = useActiveWorkoutStore((s) => s.reset)

  return useCallback(async (): Promise<SaveWorkoutSessionResult | null> => {
    // S5: si el entreno empezó antes del solo lectura, la guardia deja guardarlo
    // y habilita la evaluación de logros derivada de este guardado.
    if (!guardUserDataWrite('finishWorkout')) return null
    const state = useActiveWorkoutStore.getState()
    if (state.exercises.length === 0) return null

    const snapshot: WorkoutSessionSnapshot = {
      exercises: state.exercises,
      startedAt: state.startedAt,
      routineId: state.routineId,
      routineDayId: state.routineDayId,
      // La nota de la sesión activa se persiste con el workout al finalizar (F98.1).
      notes: state.sessionNote,
    }

    const saved = await saveWorkoutSession(snapshot, existingPRs)
    // F161 T8b: recién con el entreno confirmado se toma la captura de pulso (en
    // memoria si el servicio está cargado, o persistida) antes de resetear/montar.
    const captureRaw = state.startedAt
      ? takeLiveHeartRateCaptureRaw(state.startedAt)
      : null
    if (captureRaw) {
      const saveTask = import('@/data/liveHeartRateWorkout')
        .then(({ completeLiveHeartRateWorkout }) =>
          completeLiveHeartRateWorkout(saved.workoutId, { captureRaw }),
        )
        .catch(() => undefined)
      await waitAtMost(saveTask, LIVE_HEART_RATE_SAVE_WAIT_MS)
    }
    // S5: recuerda el workout guardado para permitir su nota en solo lectura.
    markExemptWorkoutSaved(saved.workoutId)
    reset()
    return saved
  }, [existingPRs, reset])
}
