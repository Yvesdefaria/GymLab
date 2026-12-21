// Lógica completa de la sesión activa: estado, efectos de guardia (warmup, salida, back físico)
// y acciones de serie/ejercicio/guardado, desacoplada de la presentación (F92).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { isNative } from '@/platform'
import { registerBackHandler } from '@/lib/backHandlers'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { usePRs } from '@/hooks/usePRs'
import { useStreak } from '@/hooks/useStreak'
import { useSetting, useWakeLock } from '@/hooks/useSettings'
import { useExerciseCatalog } from '@/hooks/useExerciseCatalog'
import { useStartSession } from '@/hooks/useStartSession'
import { useExerciseNotesMap } from '@/hooks/useExerciseNote'
import { useFinishWorkout } from '@/hooks/useFinishWorkout'
import { useActiveProgram } from '@/hooks/useActiveProgram'
import { useBlockSuggestions } from '@/hooks/useBlockSuggestions'
import { computeSessionStats, countZeroWeightSets, sessionProgressPct } from '@/domain/sessionProgress'
import { completedSetsForSuggestions, type ActiveSetInput } from '@/domain/sessionSuggestions'
import { planDayProposal, type DayProposal } from '@/domain/workingProgression'
import { calcRestRecommendation } from '@/domain/restRecommendation'
import { DEFAULT_BAR_KG } from '@/domain/calculators/plates'
import { mapToRestCategory, mapToTrainingGoal } from '@/domain/restCategoryMapper'
import { restAdviceMinutes } from '@/domain/restAdvice'
import { playBoxingBellSound } from '@/lib/feedback'
import { haptics } from '@/lib/haptics'
import { logger } from '@/lib/logger'
import { track } from '@/lib/telemetry'
import type { MuscleGroup, WorkoutSet } from '@/domain/types'

// Resumen de sesión guardada que se muestra tras finalizar.
export interface SessionSummary {
  workoutId: number
  totalVolume: number
  bodyweightReps: number
  completedSets: number
  totalSets: number
  durationMin: number
  prCount: number
  exerciseCount: number
  streak: number
  skippedSets: number
}

// Map vacío estable: valor por defecto mientras el historial reciente aún no cargó.
const EMPTY_WORKING_SETS = new Map<number, WorkoutSet[]>()

export const useActiveSession = (
  setsByExercise: Map<number, WorkoutSet[]> = EMPTY_WORKING_SETS
) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [showPicker, setShowPicker] = useState(false)
  const [showPlates, setShowPlates] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [zeroWeightConfirm, setZeroWeightConfirm] = useState(0)
  const [showWarmup, setShowWarmup] = useState(false)
  const [lastCompletedExercise, setLastCompletedExercise] = useState<{
    muscleGroup?: MuscleGroup
    exerciseName: string
    rpe?: number
    rir?: number
  } | null>(null)
  const [summary, setSummary] = useState<SessionSummary | null>(null)

  const exercises = useActiveWorkoutStore((s) => s.exercises)
  const startedAt = useActiveWorkoutStore((s) => s.startedAt)
  const completeExercise = useActiveWorkoutStore((s) => s.completeExercise)
  const pushUndo = useActiveWorkoutStore((s) => s.pushUndo)
  const { prs, prMap, prByKey, prMaxWeight } = usePRs()
  const { program, routine } = useActiveProgram()
  const streakInfo = useStreak(program?.weekdays?.length)
  const keepScreenAwake = useSetting('keepScreenAwake')
  const confirmLeaveSession = useSetting('confirmLeaveSession')
  const restVibrate = useSetting('restVibrate')
  const autoStartRest = useSetting('autoStartRest')
  const loadProgressionPct = useSetting('loadProgressionPct')
  const showLoadSuggestionSetting = useSetting('showLoadSuggestion')
  const unitsSetting = useSetting('units')
  const showRpeSetting = useSetting('showRpe')
  const showRirSetting = useSetting('showRir')
  const settings = useMemo(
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
  const categoryFor = useMemo(() => {
    const map = new Map(catalogExercises.map((e) => [e.id, e.category ?? 'strength']))
    return (exerciseId: number) => map.get(exerciseId)
  }, [catalogExercises])
  const slugFor = useMemo(() => {
    const map = new Map(catalogExercises.map((e) => [e.id, e.slug]))
    return (exerciseId: number) => map.get(exerciseId)
  }, [catalogExercises])
  // Barra de discos por ejercicio (F155.4): solo los que declaran barra; null = sin línea.
  const barKgFor = useMemo(() => {
    const map = new Map(
      catalogExercises.map((e) => [e.id, e.equipment.includes('barra') ? DEFAULT_BAR_KG : null]),
    )
    return (exerciseId: number) => map.get(exerciseId) ?? null
  }, [catalogExercises])
  const finishWorkout = useFinishWorkout(prs)
  const notesMap = useExerciseNotesMap(exercises.map((ex) => ex.exerciseId))
  const noteFor = useMemo(() => (exerciseId: number) => notesMap.get(exerciseId), [notesMap])

  // Sesión «viva» = iniciada, con ejercicios y sin resumen mostrado; mantiene pantalla encendida.
  const hasActiveSession = startedAt !== null && exercises.length > 0 && !summary
  useWakeLock(settings.keepScreenAwake && hasActiveSession)

  // Muestra calentamiento guiado al inicio de la sesión (una vez por sesión: el flag persiste
  // en el store para no reabrirlo tras recargar o reentrar aunque se haya saltado/terminado).
  const warmupSeen = useActiveWorkoutStore((s) => s.warmupSeen)
  const markWarmupSeen = useActiveWorkoutStore((s) => s.markWarmupSeen)
  useEffect(() => {
    if (hasActiveSession && exercises.length > 0 && !summary && !warmupSeen) {
      markWarmupSeen()
      setShowWarmup(true)
    }
  }, [hasActiveSession, exercises.length, summary, warmupSeen, markWarmupSeen])

  // Avisa antes de cerrar/recargar el navegador si hay sesión en curso y la preferencia lo pide.
  useEffect(() => {
    if (!hasActiveSession || !settings.confirmLeaveSession) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [hasActiveSession, settings.confirmLeaveSession])

  // Estado fresco del guard en una ref: el handler se registra UNA sola vez para
  // conservar su lugar al fondo de la pila LIFO. Si dependiera de `confirmLeave`, al
  // abrirse el sheet de confirmación se re-registraría arriba y se comería el back que
  // debe cerrar ese sheet (F134/T1, R3-session-stack-reorder).
  const backGuardRef = useRef({
    hasActiveSession,
    confirmLeave,
    confirmOnLeave: settings.confirmLeaveSession,
  })
  useEffect(() => {
    backGuardRef.current = {
      hasActiveSession,
      confirmLeave,
      confirmOnLeave: settings.confirmLeaveSession,
    }
  }, [hasActiveSession, confirmLeave, settings.confirmLeaveSession])

  useEffect(() => {
    if (!isNative()) return
    return registerBackHandler(() => {
      const guard = backGuardRef.current
      // Con el sheet abierto, no navegar: forzar una decisión explícita.
      if (guard.confirmLeave) return true
      if (guard.hasActiveSession && guard.confirmOnLeave) {
        setConfirmLeave(true)
        return true
      }
      return false
    })
  }, [])

  // Al marcar una serie: feedback sonoro/vibración, arranque automático del descanso y captura del ejercicio.
  // Estable (lectura fresca del store + deps settings/catálogo): llega a los bloques memoizados
  // sin recrearse en cada render y sin re-renderizarlos por cambios ajenos (tarea 91.2).
  const handleSetCompleted = useCallback((exerciseId: number, setId: string, completed: boolean) => {
    if (!completed) return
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
  }, [settings, catalogExercises])

  // Añade un ejercicio libre a la sesión (con precarga de último peso según ajustes).
  // Registra el undo previo: el «+» del selector deja deshacer el alta (exercise-picker R3).
  const handleAddExercise = async (exerciseId: number, exerciseName: string) => {
    pushUndo(exerciseName, { messageKey: 'layout.undo.added' })
    await startFreeExercise(exerciseId, exerciseName)
    setShowPicker(false)
  }

  // Elimina un ejercicio de la sesión, guardando la acción para poder deshacerla (UndoToast).
  // Lee el estado fresco del store para no capturar `exercises` (mantiene el callback estable).
  const handleRemoveExercise = useCallback((exerciseId: number) => {
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    if (!ex) return
    pushUndo(ex.exerciseName)
    useActiveWorkoutStore.getState().removeExercise(exerciseId)
  }, [pushUndo])

  // Elimina una serie concreta y deja registrada la acción en el histórico de deshacer.
  const handleRemoveSet = useCallback((exerciseId: number, setId: string) => {
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    const set = ex?.sets.find((s) => s.id === setId)
    pushUndo(
      set
        ? t('session.serieDe', { numero: set.setNumber, ejercicio: ex?.exerciseName ?? '' })
        : t('session.serie')
    )
    useActiveWorkoutStore.getState().removeSet(exerciseId, setId)
  }, [t, pushUndo])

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

  // Bloquea el enlace «atrás» mostrando el sheet de confirmación si hay sesión sin guardar.
  const handleLeave = (e?: React.MouseEvent) => {
    if (!hasActiveSession || !settings.confirmLeaveSession) return
    e?.preventDefault()
    setConfirmLeave(true)
  }

  // Estadísticas en vivo de la sesión para la cabecera y el anillo de progreso.
  const { totalVolume, bodyweightReps, completedSets, totalSets } = useMemo(
    () => computeSessionStats(exercises),
    [exercises]
  )
  const pct = sessionProgressPct(completedSets, totalSets)

  // Series completadas formateadas para el motor de sugerencias.
  const suggestionSets = useMemo(() => completedSetsForSuggestions(exercises), [exercises])

  // Propuesta del día por ejercicio (F122): la escalada hacia el próximo peso de trabajo,
  // solo con evidencia de margen y permiso del freno; `null` = silencio (sin propuesta).
  // Se re-arma sobre las series PENDIENTES de trabajo: eso es lo que el tap va a escribir.
  const dayProposalByExercise = useMemo<Record<number, DayProposal>>(() => {
    const proposals: Record<number, DayProposal> = {}
    for (const ex of exercises) {
      const history = setsByExercise.get(ex.exerciseId)
      if (!history || history.length === 0) continue
      const pendingCount = ex.sets.filter((s) => !s.completed && !s.isWarmup).length
      if (pendingCount === 0) continue
      const proposal = planDayProposal({
        sets: history,
        setCount: pendingCount,
        prWeightKg: prMaxWeight.get(ex.exerciseId) ?? 0,
        // El tamaño del micro paso sigue la progresión configurada («Progresión (%)»).
        microStepPct: settings.loadProgressionPct,
      })
      if (proposal) proposals[ex.exerciseId] = proposal
    }
    return proposals
  }, [exercises, setsByExercise, prMaxWeight, settings.loadProgressionPct])

  // Entrada del motor F63: e1RM conocido por ejercicio y series activas tal cual.
  const knownE1RM = useMemo<Record<number, number>>(
    () => Object.fromEntries([...prMap.entries()].map(([id, pr]) => [id, pr.estimated1RM])),
    [prMap]
  )
  const activeSetsInput = useMemo<ActiveSetInput[]>(
    () =>
      exercises.flatMap((ex) =>
        ex.sets.map((s) => ({
          exerciseId: ex.exerciseId,
          weightKg: s.weightKg,
          isWarmup: s.isWarmup,
          completed: s.completed,
          setNumber: s.setNumber,
        }))
      ),
    [exercises]
  )

  // Minutos de descanso recomendados por ejercicio (F97.1/D1): se derivan de la MISMA
  // recomendación que consume Auto, usando el último set completado de cada ejercicio,
  // para que el aviso inline y el temporizador coincidan por construcción.
  const restMinutesByExercise = useMemo<Record<number, number>>(() => {
    const goal = mapToTrainingGoal(routine?.objective ?? 'general')
    const entries: Record<number, number> = {}
    for (const ex of exercises) {
      const completed = ex.sets.filter((s) => s.completed && !s.isWarmup)
      if (completed.length === 0) continue
      const last = completed[completed.length - 1]
      const catalogEx = catalogExercises.find((c) => c.id === ex.exerciseId)
      const category = mapToRestCategory(catalogEx?.muscleGroup ?? 'pecho', ex.exerciseName)
      entries[ex.exerciseId] = restAdviceMinutes(
        calcRestRecommendation(category, goal, last.rpe, last.rir).recommendedSeconds
      )
    }
    return entries
  }, [exercises, catalogExercises, routine?.objective])

  // Acciones de un toque de las sugerencias (undoables por ejercicio). Callbacks ESTABLES:
  // leen el estado fresco del store, así el memo de los bloques no se vence al teclear
  // (tareas 91.2/F98.2). Sustituyen al overlay retirado.
  const handleApplyWeight = useCallback((exerciseId: number, targetKg: number) => {
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    pushUndo(ex ? `${ex.exerciseName} (${targetKg} kg)` : t('workout.pesoShort'))
    useActiveWorkoutStore.getState().applyWeightToRemaining(exerciseId, targetKg)
  }, [pushUndo, t])
  const handleAddWarmup = useCallback((exerciseId: number, warmupWeightKg: number) => {
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    pushUndo(ex ? `${ex.exerciseName} (warmup)` : 'Warmup')
    useActiveWorkoutStore.getState().addWarmupSet(exerciseId, warmupWeightKg)
  }, [pushUndo])
  // F122: la propuesta del día escribe la escalada completa (pesos en orden) sobre las
  // pendientes de trabajo; un solo undo la revierte entera.
  const handleApplyEscalada = useCallback((exerciseId: number, weightsKg: number[]) => {
    const ex = useActiveWorkoutStore.getState().exercises.find((e) => e.exerciseId === exerciseId)
    pushUndo(ex ? `${ex.exerciseName} (escalada)` : 'Escalada')
    useActiveWorkoutStore.getState().applyEscalada(exerciseId, weightsKg)
  }, [pushUndo])

  // Sugerencia viva por bloque (F98.2): UNA pasada por el motor a nivel de página,
  // repartida como Map<exerciseId, sugerencia> con referencias estabilizadas (91.2).
  const suggestions = useBlockSuggestions({
    completedSets: suggestionSets,
    knownE1RM,
    activeSets: activeSetsInput,
    restMinutesByExercise,
    // F118/G3: el toggle gobierna las propuestas de peso de bajar; la propuesta del día
    // (F122) lleva su propio gate en la superficie del bloque.
    includeLoadSuggestions: settings.showLoadSuggestion,
  })

  return {
    // estado y datos para la vista
    exercises,
    startedAt,
    totalVolume,
    bodyweightReps,
    completedSets,
    totalSets,
    pct,
    suggestions,
    dayProposalByExercise,
    lastCompletedExercise,
    saving,
    showPicker,
    showPlates,
    confirmLeave,
    zeroWeightConfirm,
    showWarmup,
    summary,
    units: settings.units,
    prMap,
    prByKey,
    showRpe: settings.showRpe,
    showRir: settings.showRir,
    // Sugerencia de carga por bloque (F120/CAR-2): los ajustes bajan por props a los
    // bloques para que cada uno no abra su propia liveQuery de settings.
    showLoadSuggestion: settings.showLoadSuggestion,
    routineObjective: routine?.objective,
    categoryFor,
    slugFor,
    barKgFor,
    noteFor,
    completeExercise,
    // acciones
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
    handleFinish,
    handleLeave,
    confirmLeaveConfirm: () => {
      setConfirmLeave(false)
      // F136.7: la hoja promete descartar el progreso; sin este reset la sesión
      // seguía viva y la home ofrecía «Continuar entreno» con 0 series.
      useActiveWorkoutStore.getState().reset()
      navigate('/')
    },
    cancelLeave: () => setConfirmLeave(false),
    confirmZeroWeight: () => {
      setZeroWeightConfirm(0)
      void doFinish()
    },
    cancelZeroWeight: () => setZeroWeightConfirm(0),
    closeWarmup: () => setShowWarmup(false),
  }
}