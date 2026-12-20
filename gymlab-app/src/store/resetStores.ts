// Reset de los stores en memoria durante el factory reset (F144.4).
// Vive en store (Fase 160 T8, 07c §7) para que hooks no importen app y data/factoryReset
// siga sin depender de store (recibe resetStores inyectado).
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { useEquipmentStore } from '@/store/equipmentStore'
import { useGoalStore } from '@/store/goalStore'
import { usePlannerStore } from '@/store/plannerStore'
import { useRoutineDraftStore } from '@/store/routineDraftStore'

// Best-effort por paso (112.followups-3): con la DB ya wipeada, un paso que lanza
// no debe abortar el wipe — quedar a mitad de camino es peor que un paso fallido.
const bestEffort = (step: () => void): void => {
  try {
    step()
  } catch {
    // el wipe continúa.
  }
}

export const resetAllStores = (): void => {
  // Best-effort por store: con la DB ya wipeada, un store que falle no puede
  // bloquear los siguientes ni los pasos de storage + reload.
  // ANTES de tocar storage: ningún writer debounced debe resucitar estado (D4).
  bestEffort(() => useActiveWorkoutStore.getState().reset())
  // El persist del entreno activo difiere la escritura 400 ms: sin esto, al
  // limpiar la clave en el paso 4 el timer pendiente la recrearía vacía (112b).
  // `persist.clearStorage()` pasa por el storage debounced, que flushea y
  // cancela el timer en su `removeItem`.
  bestEffort(() => useActiveWorkoutStore.persist.clearStorage())
  bestEffort(() => useEquipmentStore.getState().clear())
  bestEffort(() => useGoalStore.getState().reset())
  // Borrador de rutina y config del planificador: mismo criterio que el entreno
  // activo, clearStorage() flushea el timer pendiente antes de borrar la clave.
  bestEffort(() => useRoutineDraftStore.getState().clearDraft())
  bestEffort(() => useRoutineDraftStore.persist.clearStorage())
  bestEffort(() => usePlannerStore.getState().reset())
  bestEffort(() => usePlannerStore.persist.clearStorage())
}
