// Borrado permanente de una sesión (F98.6): cascada atómica workout + series +
// journal y recálculo de los PRs afectados. La UI no toca `db`; esta capa la orquesta.
import { workoutRepo, workoutSetRepo, sessionJournalRepo, prRepo } from '@/data/repositories/facades/workouts'
import { wearableRepo, type WearableRepository } from '@/data/repositories/facades/wearables'
import { db } from '@/data/repositories/dexie/db'
import { bestPRsFromSets } from '@/domain/prs'
import type {
  WorkoutRepository,
  WorkoutSetRepository,
  SessionJournalRepository,
  PRRepository,
} from '@/data/repositories/types'

// Dependencias inyectables: en producción son los repos Dexie; los tests las sustituyen.
export interface WorkoutDeletionDeps {
  transaction: <T>(scope: () => Promise<T>) => Promise<T>
  workoutSets: Pick<WorkoutSetRepository, 'getByWorkout' | 'getByExercise' | 'deleteByWorkout'>
  sessionJournals: Pick<SessionJournalRepository, 'delete'>
  workouts: Pick<WorkoutRepository, 'getById' | 'delete'>
  prs: Pick<PRRepository, 'upsert' | 'deleteByExercise'>
  heartRates: Pick<WearableRepository, 'deleteHeartRateByWorkoutUid'>
}

const defaultDeps: WorkoutDeletionDeps = {
  // Una sola transacción rw sobre las cinco tablas: la cascada es atómica (D8).
  transaction: (scope) =>
    db.transaction(
      'rw',
      [db.workouts, db.workoutSets, db.sessionJournals, db.prs, db.workoutHeartRates],
      scope,
    ),
  workoutSets: workoutSetRepo,
  sessionJournals: sessionJournalRepo,
  workouts: workoutRepo,
  prs: prRepo,
  heartRates: wearableRepo,
}

// Borra una sesión y todo su rastro. Los PRs de los ejercicios con series en la
// sesión se recalculan sobre las series restantes (mejor peso por ejercicio+reps, o
// eliminación si no queda ninguna); los ejercicios no afectados no se tocan. Idempotente.
export const deleteWorkoutSession = async (
  workoutId: number,
  deps: WorkoutDeletionDeps = defaultDeps
): Promise<void> => {
  // Los ejercicios afectados se leen antes del borrado (sus series ya no existirán).
  const sets = await deps.workoutSets.getByWorkout(workoutId)
  const affectedExerciseIds = Array.from(new Set(sets.map((set) => set.exerciseId)))
  const workout = await deps.workouts.getById(workoutId)

  await deps.transaction(async () => {
    await deps.workoutSets.deleteByWorkout(workoutId)
    await deps.sessionJournals.delete(workoutId)
    await deps.workouts.delete(workoutId)
    // Fase 161: el pulso del reloj referencia al workout por su uid estable.
    if (workout?.uid) await deps.heartRates.deleteHeartRateByWorkoutUid(workout.uid)

    for (const exerciseId of affectedExerciseIds) {
      const remaining = await deps.workoutSets.getByExercise(exerciseId)
      const best = bestPRsFromSets(remaining)
      await deps.prs.deleteByExercise(exerciseId)
      for (const pr of best) await deps.prs.upsert(pr)
    }
  })
}
