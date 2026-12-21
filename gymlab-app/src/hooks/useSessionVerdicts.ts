// Adaptador de datos del veredicto (F155.3): junta el plan congelado del workout, las
// series y el historial, y llama al dominio. Ningún componente calcula reglas.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  judgeProgression,
  type ProgressionAttempt,
  type ProgressionResult,
  type ProgressionSet,
} from '@/domain/progression'
import type { AppLanguage } from '@/contracts/language'
import type { Exercise, Workout, WorkoutSet } from '@/domain/types'
import { localizeExercise } from '@/i18n/catalog/exercises'
import { useExerciseCatalog } from './useExerciseCatalog'

const HISTORY_LIMIT = 4

const EMPTY_WORKOUTS: Workout[] = []
const EMPTY_SETS: WorkoutSet[] = []

export interface SessionVerdict {
  exerciseId: number
  name: string
  result: ProgressionResult
}

export interface SessionVerdictsData {
  ready: boolean
  verdicts: SessionVerdict[]
}

const toProgressionSets = (sets: readonly WorkoutSet[]): ProgressionSet[] =>
  sets.map((set) => ({
    reps: set.reps,
    weightKg: set.weightKg,
    completed: set.completed,
    isWarmup: set.isWarmup,
  }))

// Tren superior +2,5 kg; pierna y glúteo +5 kg (ACSM: extremo bajo para músculos chicos).
const incrementFor = (exercise: Exercise | undefined) =>
  exercise && (exercise.muscleGroup === 'pierna' || exercise.muscleGroup === 'gluteo') ? 5 : 2.5

export interface SessionVerdictsHistory {
  workouts: readonly Workout[]
  sets: readonly WorkoutSet[]
}

export const useSessionVerdicts = (
  workout: Workout | undefined,
  currentSets: readonly WorkoutSet[],
  history?: SessionVerdictsHistory,
): SessionVerdictsData => {
  const { i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const { exercises, loading } = useExerciseCatalog()
  // El historial llega del proveedor único (07c H4): sin getAll de workouts/sets.
  const allWorkouts = history?.workouts ?? EMPTY_WORKOUTS
  const allSets = history?.sets ?? EMPTY_SETS

  const verdicts = useMemo(() => {
    if (!workout) return []
    const catalogById = new Map(exercises.map((exercise) => [exercise.id, exercise] as const))
    const setsByWorkoutExercise = new Map<string, WorkoutSet[]>()
    for (const set of allSets) {
      const key = `${set.workoutId}:${set.exerciseId}`
      const list = setsByWorkoutExercise.get(key) ?? []
      list.push(set)
      setsByWorkoutExercise.set(key, list)
    }
    const ordered = [...allWorkouts].sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    const exerciseIds = [...new Set(currentSets.map((set) => set.exerciseId))]

    return exerciseIds.map((exerciseId) => {
      const exercise = catalogById.get(exerciseId)
      const plan = workout.planSnapshot?.[exerciseId] ?? null
      const history: ProgressionAttempt[] = ordered
        .filter((entry) => entry.id !== workout.id && entry.planSnapshot?.[exerciseId])
        .slice(-HISTORY_LIMIT)
        .map((entry) => ({
          plan: entry.planSnapshot![exerciseId],
          sets: toProgressionSets(setsByWorkoutExercise.get(`${entry.id}:${exerciseId}`) ?? []),
        }))
      const result = judgeProgression({
        plan,
        sets: toProgressionSets(currentSets.filter((set) => set.exerciseId === exerciseId)),
        history,
        increment: incrementFor(exercise),
      })
      return {
        exerciseId,
        name: exercise ? localizeExercise(exercise, lang).name : `Ejercicio ${exerciseId}`,
        result,
      }
    })
  }, [workout, currentSets, exercises, allWorkouts, allSets, lang])

  return { ready: !loading && Boolean(workout), verdicts }
}
