// Derivaciones puras de la sesión activa (memos): catálogo, estadísticas, propuesta
// del día, e1RM conocido y descanso recomendado (Fase 160 T3, 07c H9).
import { useMemo } from 'react'
import { computeSessionStats, sessionProgressPct } from '@/domain/sessionProgress'
import {
  completedSetsForSuggestions,
  type ActiveSetInput,
} from '@/domain/sessionSuggestions'
import { planDayProposal, type DayProposal } from '@/domain/workingProgression'
import { calcRestRecommendation } from '@/domain/restRecommendation'
import { defaultBarKgForUnits } from '@/domain/calculators/plates'
import type { Units } from '@/domain/settings'
import { mapToRestCategory, mapToTrainingGoal } from '@/domain/restCategoryMapper'
import { restAdviceMinutes } from '@/domain/restAdvice'
import type { ActiveExercise } from '@/domain/activeSession'
import type { Exercise, PRRecord, WorkoutSet } from '@/domain/types'
import type { SessionObjective } from './types'

export interface SessionDerivedInput {
  exercises: ActiveExercise[]
  setsByExercise: Map<number, WorkoutSet[]>
  prMap: Map<number, PRRecord>
  prMaxWeight: Map<number, number>
  catalogExercises: Exercise[]
  notesMap: Map<number, string>
  routineObjective?: SessionObjective
  loadProgressionPct: number
  units?: Units
}

export const useSessionDerived = ({
  exercises,
  setsByExercise,
  prMap,
  prMaxWeight,
  catalogExercises,
  notesMap,
  routineObjective,
  loadProgressionPct,
  units = 'kg',
}: SessionDerivedInput) => {
  const categoryFor = useMemo(() => {
    const map = new Map(catalogExercises.map((e) => [e.id, e.category ?? 'strength']))
    return (exerciseId: number) => map.get(exerciseId)
  }, [catalogExercises])
  const slugFor = useMemo(() => {
    const map = new Map(catalogExercises.map((e) => [e.id, e.slug]))
    return (exerciseId: number) => map.get(exerciseId)
  }, [catalogExercises])
  // Barra de discos por ejercicio (F155.4/F160 S1): solo los que declaran barra; null = sin línea.
  const barKgFor = useMemo(() => {
    const barKg = defaultBarKgForUnits(units)
    const map = new Map(
      catalogExercises.map((e) => [e.id, e.equipment.includes('barra') ? barKg : null])
    )
    return (exerciseId: number) => map.get(exerciseId) ?? null
  }, [catalogExercises, units])
  const noteFor = useMemo(() => (exerciseId: number) => notesMap.get(exerciseId), [notesMap])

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
        microStepPct: loadProgressionPct,
        units,
      })
      if (proposal) proposals[ex.exerciseId] = proposal
    }
    return proposals
  }, [exercises, setsByExercise, prMaxWeight, loadProgressionPct, units])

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
    const goal = mapToTrainingGoal(routineObjective ?? 'general')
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
  }, [exercises, catalogExercises, routineObjective])

  return {
    categoryFor,
    slugFor,
    barKgFor,
    noteFor,
    totalVolume,
    bodyweightReps,
    completedSets,
    totalSets,
    pct,
    suggestionSets,
    dayProposalByExercise,
    knownE1RM,
    activeSetsInput,
    restMinutesByExercise,
  }
}
