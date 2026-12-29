// Acciones de la sesión activa: series, ejercicios, sugerencias, salida y descarte
// del progreso. Callbacks estables donde el memo de los bloques lo exige (07c H9).
import { useCallback, type MouseEvent } from 'react'
import type { TFunction } from 'i18next'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import type { ActiveWorkoutState } from '@/store/activeWorkout/types'
import { playBoxingBellSound } from '@/lib/feedback'
import { haptics } from '@/lib/haptics'
import { guardUserDataWrite } from '@/hooks/readOnlyGuard'
import { clearLiveHeartRateCaptureStorage } from '@/lib/liveHeartRateCaptureStorage'
import { formatWeight } from '@/domain/settings'
import type { Exercise } from '@/domain/types'
import type { LastCompletedExercise, SessionSettings } from './types'

export interface SessionActionsInput {
  settings: SessionSettings
  catalogExercises: Exercise[]
  hasActiveSession: boolean
  pushUndo: ActiveWorkoutState['pushUndo']
  startFreeExercise: (exerciseId: number, exerciseName: string) => Promise<void>
  navigate: (to: string) => void
  t: TFunction
  setShowPicker: (value: boolean) => void
  setShowPlates: (value: boolean) => void
  setConfirmLeave: (value: boolean) => void
  setLastCompletedExercise: (value: LastCompletedExercise | null) => void
  setShowWarmup: (value: boolean) => void
}

export const useSessionActions = ({
  settings,
  catalogExercises,
  hasActiveSession,
  pushUndo,
  startFreeExercise,
  navigate,
  t,
  setShowPicker,
  setShowPlates,
  setConfirmLeave,
  setLastCompletedExercise,
  setShowWarmup,
}: SessionActionsInput) => {
  // Al marcar una serie: feedback sonoro/vibración, arranque automático del descanso y captura del ejercicio.
  // Estable (lectura fresca del store + deps settings/catálogo): llega a los bloques memoizados
  // sin recrearse en cada render y sin re-renderizarlos por cambios ajenos (tarea 91.2).
  const handleSetCompleted = useCallback((exerciseId: number, setId: string, completed: boolean) => {
    if (!completed) return
    if (!guardUserDataWrite('workout')) return
    playBoxingBellSound()
    if (settings.restVibrate) haptics(60, { enabled: settings.restVibrate })
    const { exercises, restSeconds, startRest } = useActiveWorkoutStore.getState()
    if (settings.autoStartRest && restSeconds > 0) startRest()
    const exercise = exercises.find((e) => e.exerciseId === exerciseId)
    if (exercise) {
      const set = exercise.sets.find((s) => s.id === setId)
      const catalogEx = catalogExercises.find((c) => c.id === exercise.exerciseId)
      setLastCompletedExercise({
        muscleGroup: catalogEx?.muscleGroup,
        exerciseName: exercise.exerciseName,
        rpe: set?.rpe,
        rir: set?.rir,
      })
    }
  }, [settings, catalogExercises, setLastCompletedExercise])

  // Añade un ejercicio libre a la sesión (con precarga de último peso según ajustes).
  // Registra el undo previo: el «+» del selector deja deshacer el alta (exercise-picker R3).
  const handleAddExercise = async (exerciseId: number, exerciseName: string) => {
    if (!guardUserDataWrite('workout')) return
    pushUndo(exerciseName, { messageKey: 'layout.undo.added' })
    await startFreeExercise(exerciseId, exerciseName)
    setShowPicker(false)
  }

  // Elimina un ejercicio de la sesión, guardando la acción para poder deshacerla (UndoToast).
  // Lee el estado fresco del store para no capturar `exercises` (mantiene el callback estable).
  const handleRemoveExercise = useCallback((exerciseId: number) => {
    if (!guardUserDataWrite('workout')) return
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    if (!ex) return
    pushUndo(ex.exerciseName)
    useActiveWorkoutStore.getState().removeExercise(exerciseId)
  }, [pushUndo])

  // Elimina una serie concreta y deja registrada la acción en el histórico de deshacer.
  const handleRemoveSet = useCallback((exerciseId: number, setId: string) => {
    if (!guardUserDataWrite('workout')) return
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    const set = ex?.sets.find((s) => s.id === setId)
    pushUndo(
      set
        ? t('session.serieDe', { numero: set.setNumber, ejercicio: ex?.exerciseName ?? '' })
        : t('session.serie')
    )
    useActiveWorkoutStore.getState().removeSet(exerciseId, setId)
  }, [t, pushUndo])

  // Bloquea el enlace «atrás» mostrando el sheet de confirmación si hay sesión sin guardar.
  const handleLeave = (e?: MouseEvent) => {
    if (!hasActiveSession || !settings.confirmLeaveSession) return
    e?.preventDefault()
    setConfirmLeave(true)
  }

  // Acciones de un toque de las sugerencias (undoables por ejercicio). Callbacks ESTABLES:
  // leen el estado fresco del store, así el memo de los bloques no se vence al teclear
  // (tareas 91.2/F98.2). Sustituyen al overlay retirado.
  const handleApplyWeight = useCallback((exerciseId: number, targetKg: number) => {
    if (!guardUserDataWrite('workout')) return
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    pushUndo(ex ? `${ex.exerciseName} (${formatWeight(targetKg, settings.units)})` : t('workout.pesoShort'))
    useActiveWorkoutStore.getState().applyWeightToRemaining(exerciseId, targetKg)
  }, [pushUndo, t, settings.units])
  const handleAddWarmup = useCallback((exerciseId: number, warmupWeightKg: number) => {
    if (!guardUserDataWrite('workout')) return
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    pushUndo(ex ? `${ex.exerciseName} (warmup)` : 'Warmup')
    useActiveWorkoutStore.getState().addWarmupSet(exerciseId, warmupWeightKg)
  }, [pushUndo])
  // F122: la propuesta del día escribe la escalada completa (pesos en orden) sobre las
  // pendientes de trabajo; un solo undo la revierte entera.
  const handleApplyEscalada = useCallback((exerciseId: number, weightsKg: number[]) => {
    if (!guardUserDataWrite('workout')) return
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    pushUndo(ex ? `${ex.exerciseName} (escalada)` : 'Escalada')
    useActiveWorkoutStore.getState().applyEscalada(exerciseId, weightsKg)
  }, [pushUndo])

  return {
    openPicker: () => setShowPicker(true),
    closePicker: () => setShowPicker(false),
    openPlates: () => setShowPlates(true),
    closePlates: () => setShowPlates(false),
    handleSetCompleted,
    handleAddExercise,
    handleRemoveExercise,
    handleRemoveSet,
    handleApplyWeight,
    handleAddWarmup,
    handleApplyEscalada,
    handleLeave,
    confirmLeaveConfirm: () => {
      setConfirmLeave(false)
      if (!guardUserDataWrite('workout')) return
      // F161 T8b: descartar el entreno invalida y limpia ya su captura de pulso;
      // el servicio se descarta en diferido (chunk lazy) y sin romper la salida.
      const startedAt = useActiveWorkoutStore.getState().startedAt
      clearLiveHeartRateCaptureStorage()
      // F136.7: la hoja promete descartar el progreso; sin este reset la sesión
      // seguía viva y la home ofrecía «Continuar entreno» con 0 series.
      useActiveWorkoutStore.getState().reset()
      void import('@/data/liveHeartRateService')
        .then(({ liveHeartRateService }) =>
          liveHeartRateService.discardWorkout(startedAt ?? undefined),
        )
        .catch(() => undefined)
      navigate('/')
    },
    cancelLeave: () => setConfirmLeave(false),
    closeWarmup: () => setShowWarmup(false),
  }
}
