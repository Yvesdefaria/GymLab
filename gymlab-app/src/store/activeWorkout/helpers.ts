// Helpers puros del store de sesión activa (F144.7).
import type { ActiveSet } from '@/domain/activeSession'

// Contador + timestamp para ids de serie únicos.
let setCounter = 0
export const genSetId = () => `set-${Date.now()}-${++setCounter}`

// Convierte borradores {peso, reps} en series completas sin marcar.
export const toSets = (
  exerciseId: number,
  exerciseName: string,
  drafts: { weightKg: number; reps: number; isWarmup?: boolean }[],
  startNumber = 1,
): ActiveSet[] =>
  drafts.map((d, i) => ({
    id: genSetId(),
    exerciseId,
    exerciseName,
    setNumber: startNumber + i,
    weightKg: d.weightKg,
    reps: d.reps,
    completed: false,
    isWarmup: d.isWarmup,
  }))
