// Pila de deshacer del store de sesión activa (F144.7).
import type { ActiveExercise } from '@/domain/activeSession'
import type { StoreGet, StoreSet, UndoMessageKey } from './types'

export const createUndoActions = (set: StoreSet, get: StoreGet) => ({
  pushUndo: (label: string, options?: { messageKey?: UndoMessageKey; run?: () => void }) => {
    const { exercises, undoStack } = get()
    set({
      undoStack: [
        ...undoStack.slice(-4),
        // Copia profunda vía JSON para restaurar el estado sin referencias compartidas.
        {
          label,
          snapshot: JSON.parse(JSON.stringify(exercises)) as ActiveExercise[],
          ts: Date.now(),
          ...options,
        },
      ],
    })
  },

  undo: () => {
    const { undoStack } = get()
    if (undoStack.length === 0) return false
    // Toma el snapshot más reciente (último en pila) y restaura el estado; si la
    // entrada trae `run` (alta fuera de la sesión), ejecuta esa acción en su lugar.
    const [next, ...rest] = [...undoStack].reverse()
    if (next.run) next.run()
    else set({ exercises: next.snapshot })
    set({ undoStack: [...rest].reverse() })
    return true
  },

  clearUndo: () => set({ undoStack: [] }),
})
