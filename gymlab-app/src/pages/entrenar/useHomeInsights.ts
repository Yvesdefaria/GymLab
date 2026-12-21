// Insights del home: journal, recuperación, señales de retos, estancamientos y
// días sin entrenar (Fase 160 T3, 07c H8).
import { useMemo } from 'react'
import { useSessionJournals } from '@/hooks/useSessionJournal'
import { useRecoveryScore } from '@/hooks/useRecoveryScore'
import { useStepDays } from '@/hooks/achievements/StepsContext'
import { computeJournalInsight } from '@/domain/journalInsights'
import { deriveLevel, computeChallengeStats } from '@/domain/challenges'
import { prDateKey } from '@/domain/prs'
import { localDateOf, diffLocalDays, toLocalDateStr } from '@/domain/dates'
import { groupSetsByExercise } from '@/domain/setStats'
import type { ExerciseCategory, MuscleGroup } from '@/domain/types'
import type { HomeSummary } from './useHomeSummary'

export const useHomeInsights = (summary: HomeSummary) => {
  const { workouts, prs, sets, volumes, catalogExercises, streak } = summary

  const journals = useSessionJournals()
  const journalInsight = useMemo(
    () => computeJournalInsight(journals, workouts, volumes),
    [journals, workouts, volumes],
  )

  const recoveryScore = useRecoveryScore(workouts, journals, streak.currentStreak)

  // Días reales desde el último entreno para el copy de recuperación (el score
  // de breakdown.daysSince es una puntuación 0-100, no una cantidad de días).
  const daysSinceLastWorkout = useMemo(() => {
    const lastDate = workouts.reduce((latest, workout) => {
      const date = localDateOf(workout)
      return date > latest ? date : latest
    }, "")
    return lastDate ? diffLocalDays(lastDate, toLocalDateStr()) : null
  }, [workouts])

  const prDates = useMemo(() => prs.map((pr) => prDateKey(pr.date)), [prs])
  // Señales de los retos nuevos (F109.2): pasos vivos y mapas del catálogo
  // para cardio (categoría) y volumen por grupo muscular.
  const stepDays = useStepDays()
  const challengeLevel = useMemo(() => deriveLevel(workouts), [workouts])
  const exerciseMuscles = useMemo(() => {
    const map = new Map<number, MuscleGroup>()
    for (const exercise of catalogExercises) {
      map.set(exercise.id, exercise.muscleGroup)
    }
    return map
  }, [catalogExercises])
  const exerciseCategories = useMemo(() => {
    const map = new Map<number, ExerciseCategory>()
    for (const exercise of catalogExercises) {
      if (exercise.category) map.set(exercise.id, exercise.category)
    }
    return map
  }, [catalogExercises])
  const statsByDuration = useMemo(
    () =>
      computeChallengeStats(workouts, prDates, sets, undefined, {
        stepDays,
        exerciseMuscles,
        exerciseCategories,
      }),
    [workouts, prDates, sets, stepDays, exerciseMuscles, exerciseCategories],
  )
  // Agrupamiento de series por ejercicio compartido por plateau y proyecciones
  // (F103/T8): antes cada widget reconstruía el mismo Map desde todo el historial.
  const setsByExercise = useMemo(() => groupSetsByExercise(sets), [sets])

  return {
    journalInsight,
    recoveryScore,
    daysSinceLastWorkout,
    setsByExercise,
    challengeLevel,
    statsByDuration,
  }
}
