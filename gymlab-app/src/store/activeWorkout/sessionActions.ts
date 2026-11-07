// Acciones de ejercicios y series del store de sesión activa (F144.7).
import type { ActiveExercise, ActiveSet } from '@/domain/activeSession'
import { playBoxingBellSound } from '@/lib/feedback'
import { genSetId, toSets } from './helpers'
import type { StoreGet, StoreSet } from './types'

export const createSessionActions = (set: StoreSet, get: StoreGet) => ({
  addExercise: (exerciseId: number, exerciseName: string, providedSets?: ActiveSet[]) => {
    const { exercises, startedAt } = get()
    if (exercises.some((e) => e.exerciseId === exerciseId)) return
    const sets =
      providedSets && providedSets.length > 0
        ? providedSets
        : toSets(exerciseId, exerciseName, [{ weightKg: 0, reps: 0 }])
    set({
      exercises: [...exercises, { exerciseId, exerciseName, sets }],
    })
    // Primer ejercicio de la sesión: arranca el cronómetro y suena la campana.
    if (startedAt === null) {
      set({ startedAt: new Date().toISOString() })
      playBoxingBellSound()
    }
  },

  removeExercise: (exerciseId: number) => {
    set({ exercises: get().exercises.filter((e) => e.exerciseId !== exerciseId) })
  },

  completeExercise: (exerciseId: number) => {
    set({
      exercises: get().exercises.map((ex) => {
        if (ex.exerciseId !== exerciseId) return ex
        return {
          ...ex,
          sets: ex.sets.map((s) => ({ ...s, completed: true })),
        }
      }),
    })
  },

  addSet: (exerciseId: number) => {
    const { exercises } = get()
    set({
      exercises: exercises.map((ex) => {
        if (ex.exerciseId !== exerciseId) return ex
        // La nueva serie hereda peso y repeticiones de la última registrada.
        const lastSet = ex.sets[ex.sets.length - 1]
        return {
          ...ex,
          sets: [
            ...ex.sets,
            {
              id: genSetId(),
              exerciseId,
              exerciseName: ex.exerciseName,
              setNumber: ex.sets.length + 1,
              weightKg: lastSet?.weightKg ?? 0,
              reps: lastSet?.reps ?? 0,
              completed: false,
            },
          ],
        }
      }),
    })
  },

  removeSet: (exerciseId: number, setId: string) => {
    const { exercises } = get()
    set({
      exercises: exercises
        .map((ex) => {
          if (ex.exerciseId !== exerciseId) return ex
          return { ...ex, sets: ex.sets.filter((s) => s.id !== setId) }
        })
        // Si el ejercicio se queda sin series, se elimina de la sesión.
        .filter((ex) => ex.sets.length > 0),
    })
  },

  updateSet: (
    exerciseId: number,
    setId: string,
    changes: Partial<
      Pick<
        ActiveSet,
        | 'weightKg'
        | 'reps'
        | 'completed'
        | 'rpe'
        | 'rir'
        | 'isWarmup'
        | 'supersetGroup'
        | 'durationSeconds'
        | 'distanceMeters'
      >
    >,
  ) => {
    const { exercises } = get()
    set({
      exercises: exercises.map((ex) => {
        if (ex.exerciseId !== exerciseId) return ex
        return {
          ...ex,
          sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...changes } : s)),
        }
      }),
    })
  },

  applyWeightToRemaining: (exerciseId: number, targetKg: number) => {
    const { exercises } = get()
    set({
      exercises: exercises.map((ex) => {
        if (ex.exerciseId !== exerciseId) return ex
        return {
          ...ex,
          sets: ex.sets.map((s) =>
            // Solo pendientes de trabajo; nunca tocar completadas ni calentamiento.
            // F118/G5: el objetivo llega ABSOLUTO — antes se sumaba al peso de cada
            // serie y, con series vacías, el delta suelto escribía un peso sin sentido.
            !s.completed && !s.isWarmup
              ? { ...s, weightKg: Math.max(0, Math.round(targetKg * 2) / 2) }
              : s,
          ),
        }
      }),
    })
  },

  applyEscalada: (exerciseId: number, weightsKg: number[]) => {
    const { exercises } = get()
    set({
      exercises: exercises.map((ex) => {
        if (ex.exerciseId !== exerciseId) return ex
        let pendingIndex = 0
        return {
          ...ex,
          sets: ex.sets.map((s) => {
            // F122: la escalada escribe los pesos EN ORDEN sobre las pendientes de
            // trabajo; completadas y calentamientos quedan intactos, y las series sin
            // peso asignado (array más corto que las pendientes) no se tocan.
            if (s.completed || s.isWarmup) return s
            const target = weightsKg[pendingIndex]
            pendingIndex += 1
            if (target === undefined) return s
            return { ...s, weightKg: Math.max(0, Math.round(target * 2) / 2) }
          }),
        }
      }),
    })
  },

  addWarmupSet: (exerciseId: number, weightKg: number) => {
    const { exercises } = get()
    set({
      exercises: exercises.map((ex) => {
        if (ex.exerciseId !== exerciseId) return ex
        const warmup: ActiveSet = {
          id: genSetId(),
          exerciseId,
          exerciseName: ex.exerciseName,
          setNumber: 1,
          weightKg,
          reps: 0,
          completed: false,
          isWarmup: true,
        }
        // El calentamiento va primero; las demás series se renumeran hacia abajo.
        return {
          ...ex,
          sets: [warmup, ...ex.sets.map((s, i) => ({ ...s, setNumber: i + 2 }))],
        }
      }),
    })
  },

  markWarmupSeen: () => set({ warmupSeen: true }),

  setSessionNote: (note: string) => set({ sessionNote: note }),
})

// Evita el warning de import sin uso en el tipo de retorno inferido.
export type SessionActions = ReturnType<typeof createSessionActions>
export type { ActiveExercise }
