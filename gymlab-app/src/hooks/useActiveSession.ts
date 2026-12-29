// Fachada de la sesión activa: compone estado, datos, derivaciones, guardias y
// acciones sobre los módulos de hooks/activeSession/ (Fase 160 T3, 07c H9).
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useBlockSuggestions } from '@/hooks/useBlockSuggestions'
import { useSessionState } from './activeSession/useSessionState'
import { useSessionStore } from './activeSession/useSessionStore'
import { useSessionDerived } from './activeSession/useSessionDerived'
import { useSessionGuards } from './activeSession/useSessionGuards'
import { useSessionActions } from './activeSession/useSessionActions'
import { useSessionFinish } from './activeSession/useSessionFinish'
import type { WorkoutSet } from '@/domain/types'

export type { SessionSummary } from './activeSession/types'

// Map vacío estable: valor por defecto mientras el historial reciente aún no cargó.
const EMPTY_WORKING_SETS = new Map<number, WorkoutSet[]>()

export const useActiveSession = (
  setsByExercise: Map<number, WorkoutSet[]> = EMPTY_WORKING_SETS
) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const state = useSessionState()
  const {
    exercises,
    startedAt,
    completeExercise,
    pushUndo,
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
  } = useSessionStore()

  const derived = useSessionDerived({
    exercises,
    setsByExercise,
    prMap,
    prMaxWeight,
    catalogExercises,
    notesMap,
    routineObjective: routine?.objective,
    loadProgressionPct: settings.loadProgressionPct,
    units: settings.units,
  })

  // Sesión «viva» = iniciada, con ejercicios y sin resumen mostrado; mantiene pantalla encendida.
  const hasActiveSession = startedAt !== null && exercises.length > 0 && !state.summary
  useSessionGuards({
    hasActiveSession,
    keepScreenAwake: settings.keepScreenAwake,
    confirmLeave: state.confirmLeave,
    confirmLeaveSession: settings.confirmLeaveSession,
    exercisesLength: exercises.length,
    summary: state.summary,
    setConfirmLeave: state.setConfirmLeave,
    setShowWarmup: state.setShowWarmup,
  })

  const { handleFinish, confirmZeroWeight, cancelZeroWeight } = useSessionFinish({
    exercises,
    saving: state.saving,
    setZeroWeightConfirm: state.setZeroWeightConfirm,
    setSaving: state.setSaving,
    setSummary: state.setSummary,
    finishWorkout,
    streakInfo,
    t,
  })

  const actions = useSessionActions({
    settings,
    catalogExercises,
    hasActiveSession,
    pushUndo,
    startFreeExercise,
    navigate,
    t,
    setShowPicker: state.setShowPicker,
    setShowPlates: state.setShowPlates,
    setConfirmLeave: state.setConfirmLeave,
    setLastCompletedExercise: state.setLastCompletedExercise,
    setShowWarmup: state.setShowWarmup,
  })

  // Sugerencia viva por bloque (F98.2): UNA pasada por el motor a nivel de página,
  // repartida como Map<exerciseId, sugerencia> con referencias estabilizadas (91.2).
  const suggestions = useBlockSuggestions({
    completedSets: derived.suggestionSets,
    knownE1RM: derived.knownE1RM,
    activeSets: derived.activeSetsInput,
    restMinutesByExercise: derived.restMinutesByExercise,
    // F118/G3: el toggle gobierna las propuestas de peso de bajar; la propuesta del día
    // (F122) lleva su propio gate en la superficie del bloque.
    includeLoadSuggestions: settings.showLoadSuggestion,
    units: settings.units,
  })

  return {
    // estado y datos para la vista
    exercises,
    startedAt,
    totalVolume: derived.totalVolume,
    bodyweightReps: derived.bodyweightReps,
    completedSets: derived.completedSets,
    totalSets: derived.totalSets,
    pct: derived.pct,
    suggestions,
    dayProposalByExercise: derived.dayProposalByExercise,
    lastCompletedExercise: state.lastCompletedExercise,
    saving: state.saving,
    showPicker: state.showPicker,
    showPlates: state.showPlates,
    confirmLeave: state.confirmLeave,
    zeroWeightConfirm: state.zeroWeightConfirm,
    showWarmup: state.showWarmup,
    summary: state.summary,
    units: settings.units,
    prMap,
    prByKey,
    showRpe: settings.showRpe,
    showRir: settings.showRir,
    // Sugerencia de carga por bloque (F120/CAR-2): los ajustes bajan por props a los
    // bloques para que cada uno no abra su propia liveQuery de settings.
    showLoadSuggestion: settings.showLoadSuggestion,
    routineObjective: routine?.objective,
    categoryFor: derived.categoryFor,
    slugFor: derived.slugFor,
    barKgFor: derived.barKgFor,
    noteFor: derived.noteFor,
    completeExercise,
    // acciones
    openPicker: actions.openPicker,
    closePicker: actions.closePicker,
    openPlates: actions.openPlates,
    closePlates: actions.closePlates,
    handleSetCompleted: actions.handleSetCompleted,
    handleAddExercise: actions.handleAddExercise,
    handleRemoveExercise: actions.handleRemoveExercise,
    handleRemoveSet: actions.handleRemoveSet,
    handleApplyWeight: actions.handleApplyWeight,
    handleAddWarmup: actions.handleAddWarmup,
    handleApplyEscalada: actions.handleApplyEscalada,
    handleFinish,
    handleLeave: actions.handleLeave,
    confirmLeaveConfirm: actions.confirmLeaveConfirm,
    cancelLeave: actions.cancelLeave,
    confirmZeroWeight,
    cancelZeroWeight,
    closeWarmup: actions.closeWarmup,
  }
}
