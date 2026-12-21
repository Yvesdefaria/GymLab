// Cierre de la sesión activa: aviso de series sin peso, guardado en Dexie y
// resumen + telemetría (Fase 160 T3, 07c H9).
import type { TFunction } from 'i18next'
import type { ActiveExercise } from '@/domain/activeSession'
import { countZeroWeightSets } from '@/domain/sessionProgress'
import type { SaveWorkoutSessionResult } from '@/data/workoutSession'
import type { StreakResult } from '@/domain/types'
import { logger } from '@/lib/logger'
import { track } from '@/lib/telemetry'
import type { SessionSummary } from './types'

export interface SessionFinishInput {
  exercises: ActiveExercise[]
  saving: boolean
  setZeroWeightConfirm: (value: number) => void
  setSaving: (value: boolean) => void
  setSummary: (value: SessionSummary | null) => void
  finishWorkout: () => Promise<SaveWorkoutSessionResult | null>
  streakInfo: StreakResult
  t: TFunction
}

export const useSessionFinish = ({
  exercises,
  saving,
  setZeroWeightConfirm,
  setSaving,
  setSummary,
  finishWorkout,
  streakInfo,
  t,
}: SessionFinishInput) => {
  // Finaliza la sesión: avisa con un sheet si hay series sin peso (no suman volumen/PR).
  const handleFinish = () => {
    if (saving || exercises.length === 0) return
    const zeroWeightCount = countZeroWeightSets(exercises)
    if (zeroWeightCount > 0) {
      setZeroWeightConfirm(zeroWeightCount)
      return
    }
    void doFinish()
  }

  // Persiste la sesión en Dexie y prepara el resumen; se reutiliza tras confirmar series sin peso.
  const doFinish = async () => {
    setSaving(true)
    try {
      const result = await finishWorkout()
      if (!result) {
        setSaving(false)
        return
      }
      setSummary({
        workoutId: result.workoutId,
        totalVolume: result.totalVolume,
        bodyweightReps: result.bodyweightReps,
        completedSets: result.completedSets,
        totalSets: result.totalSets,
        durationMin: result.durationMin,
        prCount: result.prCount,
        exerciseCount: result.exerciseCount,
        streak: streakInfo.currentStreak,
        skippedSets: result.skippedSets,
      })
      track('workout_completed', {
        durationMin: result.durationMin,
        exerciseCount: result.exerciseCount,
        prCount: result.prCount,
      })
      setSaving(false)
    } catch (error) {
      logger.error('session', 'no se pudo guardar la sesión', { error })
      setSaving(false)
      window.alert(t('session.guardarError'))
    }
  }

  return {
    handleFinish,
    confirmZeroWeight: () => {
      setZeroWeightConfirm(0)
      void doFinish()
    },
    cancelZeroWeight: () => setZeroWeightConfirm(0),
  }
}
