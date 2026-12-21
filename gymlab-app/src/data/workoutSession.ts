// Persistencia de una sesión de entrenamiento: crea el workout, sus series, detecta PRs
// y devuelve el resumen de lo guardado. Orquesta repos y lógica de dominio, sin tocar UI.
import { exerciseRepo } from '@/data/repositories/facades/catalog'
import { workoutRepo, prRepo } from '@/data/repositories/facades/workouts'
import { detectPRsFromSets } from '@/domain/prs'
import { computeSessionStats } from '@/domain/sessionProgress'
import { toLocalDateStr } from '@/domain/dates'
import { musclesOf } from '@/data/exerciseMuscles'
import { db } from '@/data/repositories/dexie/db'
import { nextId } from '@/data/repositories/dexie/base'
import type { PRRecord, WorkoutSet } from '@/domain/types'
import type { MuscleSlug } from '@/domain/muscleMap'
import type { ActiveExercise } from '@/domain/activeSession'

// Instantánea de la sesión activa que se pasa al guardado (datos del store de sesión).
export interface WorkoutSessionSnapshot {
  exercises: ActiveExercise[]
  startedAt: string | null
  routineId: number | null
  routineDayId: number | null
  // Nota libre de la sesión (F98.1); opcional para no romper llamadas previas.
  notes?: string
}

// Resumen del guardado: métricas para el resumen final de la sesión.
export interface SaveWorkoutSessionResult {
  workoutId: number
  totalVolume: number
  bodyweightReps: number
  exerciseCount: number
  completedSets: number
  totalSets: number
  durationMin: number
  prCount: number
  skippedSets: number
}

// Guarda la sesión de una vez: cabecera, series completadas, PRs nuevos y resumen.
export const saveWorkoutSession = async (
  snapshot: WorkoutSessionSnapshot,
  existingPRs: readonly PRRecord[]
): Promise<SaveWorkoutSessionResult> => {
  const { exercises, startedAt, routineId, routineDayId, notes } = snapshot
  const finishedAt = new Date()
  const finishedAtISO = finishedAt.toISOString()

  const stats = computeSessionStats(exercises)

  // Congela el reparto muscular del entreno: si mañana se corrige el catálogo (auditoría
  // de músculos), este entreno ya registrado no cambia de color.
  const exerciseIds = [...new Set(exercises.map((ex) => ex.exerciseId))]
  const catalog = await exerciseRepo.getByIds(exerciseIds)
  const muscleSnapshot: Record<number, Partial<Record<MuscleSlug, number>>> = {}
  for (const exercise of catalog) {
    // Solo se congela lo que aporta estímulo: estiramientos/SMR quedan fuera del snapshot.
    const weights = musclesOf(exercise).weights
    if (Object.keys(weights).length > 0) muscleSnapshot[exercise.id] = weights
  }

  // Congela el plan de la sesión (F155.3): el veredicto del resumen se juzga contra
  // estas series/reps, no contra una rutina que el usuario edite después.
  const planSnapshot: Record<number, { sets: number; reps: number }> = {}
  for (const exercise of exercises) {
    const sets = exercise.targetSets ?? 0
    const reps = exercise.targetReps ?? 0
    if (sets > 0 && reps > 0) planSnapshot[exercise.exerciseId] = { sets, reps }
  }

  const savedSets: WorkoutSet[] = []
  let skippedSets = 0
  let workoutId = 0
  let newPRs: PRRecord[] = []

  // Una sola transacción rw sobre todo lo que toca la escritura (incluidas las lecturas
  // de catálogo de workoutRepo.create): cabecera, series y PRs se confirman juntos o no
  // se escribe nada; un fallo a mitad no deja un entreno sin series ni PRs huérfanos (D6).
  await db.transaction(
    'rw',
    [db.workouts, db.workoutSets, db.prs, db.routines, db.routineDays],
    async () => {
      workoutId = await workoutRepo.create({
        startedAt: startedAt ?? finishedAtISO,
        finishedAt: finishedAtISO,
        routineId,
        routineDayId,
        localDate: toLocalDateStr(),
        // La nota de sesión viaja en el snapshot (F98.1); sin nota se guarda vacío.
        notes: notes ?? '',
        ...(Object.keys(muscleSnapshot).length > 0 ? { muscleSnapshot } : {}),
        ...(Object.keys(planSnapshot).length > 0 ? { planSnapshot } : {}),
      })

      const setDrafts: Omit<WorkoutSet, 'id'>[] = []
      for (const ex of exercises) {
        for (const set of ex.sets) {
          if (!set.completed) continue
          const isCardio = (set.durationSeconds ?? 0) > 0
          if (set.weightKg <= 0 && set.reps <= 0 && !isCardio) {
            skippedSets += 1
            continue
          }
          setDrafts.push({
            workoutId,
            exerciseId: ex.exerciseId,
            setNumber: set.setNumber,
            weightKg: set.weightKg,
            reps: set.reps,
            completed: true,
            isWarmup: set.isWarmup,
            rpe: set.rpe,
            rir: set.rir,
            supersetGroup: set.supersetGroup,
            createdAt: finishedAtISO,
            durationSeconds: set.durationSeconds,
            distanceMeters: set.distanceMeters,
          })
        }
      }

      // Bulk insert: un solo round-trip a IndexedDB en vez de N llamadas secuenciales.
      if (setDrafts.length > 0) {
        let nextSetId = await nextId(db.workoutSets)
        const rows = setDrafts.map((draft) => {
          const id = nextSetId++
          savedSets.push({ ...draft, id })
          return { ...draft, id }
        })
        await db.workoutSets.bulkAdd(rows)
      }

      // Compara las series guardadas con los PRs previos y registra solo los nuevos.
      newPRs = detectPRsFromSets(savedSets, existingPRs)
      for (const pr of newPRs) {
        await prRepo.upsert(pr)
      }
    },
  )

  // Duración real solo si hay hora de inicio; mínimo 1 min para no mostrar 0.
  const durationMin = startedAt
    ? Math.max(1, Math.round((finishedAt.getTime() - new Date(startedAt).getTime()) / 60000))
    : 0

  return {
    workoutId,
    totalVolume: stats.totalVolume,
    bodyweightReps: stats.bodyweightReps,
    exerciseCount: stats.exerciseCount,
    completedSets: savedSets.length,
    totalSets: stats.totalSets,
    durationMin,
    prCount: newPRs.length,
    skippedSets,
  }
}
