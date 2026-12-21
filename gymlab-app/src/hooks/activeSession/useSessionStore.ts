// Lectura de datos de la sesión activa: store, logros de entrenamiento, programa,
// ajustes por campo, catálogo, notas y el guardado final (Fase 160 T3, 07c H9).
import { useMemo } from 'react'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { useTrainingStats } from '@/hooks/achievements/TrainingStatsContext'
import { useActiveProgram } from '@/hooks/useActiveProgram'
import { useSetting } from '@/hooks/useSettings'
import { useStartSession } from '@/hooks/useStartSession'
import { useExerciseCatalog } from '@/hooks/useExerciseCatalog'
import { useExerciseNotesMap } from '@/hooks/useExerciseNote'
import { useFinishWorkout } from '@/hooks/useFinishWorkout'
import type { SessionSettings } from './types'

export const useSessionStore = () => {
  const exercises = useActiveWorkoutStore((s) => s.exercises)
  const startedAt = useActiveWorkoutStore((s) => s.startedAt)
  const completeExercise = useActiveWorkoutStore((s) => s.completeExercise)
  const pushUndo = useActiveWorkoutStore((s) => s.pushUndo)
  const { prs, prMap, prByKey, prMaxWeight, streak: streakInfo } = useTrainingStats()
  const { routine } = useActiveProgram()
  const keepScreenAwake = useSetting('keepScreenAwake')
  const confirmLeaveSession = useSetting('confirmLeaveSession')
  const restVibrate = useSetting('restVibrate')
  const autoStartRest = useSetting('autoStartRest')
  const loadProgressionPct = useSetting('loadProgressionPct')
  const showLoadSuggestionSetting = useSetting('showLoadSuggestion')
  const unitsSetting = useSetting('units')
  const showRpeSetting = useSetting('showRpe')
  const showRirSetting = useSetting('showRir')
  const settings = useMemo<SessionSettings>(
    () => ({
      keepScreenAwake,
      confirmLeaveSession,
      restVibrate,
      autoStartRest,
      loadProgressionPct,
      showLoadSuggestion: showLoadSuggestionSetting,
      units: unitsSetting,
      showRpe: showRpeSetting,
      showRir: showRirSetting,
    }),
    [
      keepScreenAwake,
      confirmLeaveSession,
      restVibrate,
      autoStartRest,
      loadProgressionPct,
      showLoadSuggestionSetting,
      unitsSetting,
      showRpeSetting,
      showRirSetting,
    ]
  )
  const { startFreeExercise } = useStartSession()
  const { exercises: catalogExercises } = useExerciseCatalog()
  const finishWorkout = useFinishWorkout(prs)
  const notesMap = useExerciseNotesMap(exercises.map((ex) => ex.exerciseId))

  return {
    exercises,
    startedAt,
    completeExercise,
    pushUndo,
    prs,
    prMap,
    prByKey,
    prMaxWeight,
    streakInfo,
    routine,
    settings,
    startFreeExercise,
    catalogExercises,
    finishWorkout,
    notesMap,
  }
}
