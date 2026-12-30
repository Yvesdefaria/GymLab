// F150 U6 (S5): puente mínimo entre el host del programador (chunk diferido con
// los motores) y la línea de estado de «Más» (que no importa los motores). Mantiene
// el controlador activo y notifica a los suscriptores (useSyncExternalStore).

export interface SyncController {
  running: boolean
  manualDeferred: boolean
  syncNow: () => void
  retryFailed: () => void
}

export interface SyncControllerSnapshot {
  available: boolean
  running: boolean
  manualDeferred: boolean
}

let active: SyncController | null = null
let snapshot: SyncControllerSnapshot = {
  available: false,
  running: false,
  manualDeferred: false,
}
const listeners = new Set<() => void>()

const rebuild = (): void => {
  snapshot = active
    ? {
        available: true,
        running: active.running,
        manualDeferred: active.manualDeferred,
      }
    : { available: false, running: false, manualDeferred: false }
}

const emit = (): void => {
  for (const listener of listeners) listener()
}

export const setSyncController = (controller: SyncController | null): void => {
  active = controller
  rebuild()
  emit()
}

export const updateSyncController = (
  patch: Partial<Pick<SyncController, 'running' | 'manualDeferred'>>,
): void => {
  if (!active) return
  const nextRunning = patch.running ?? active.running
  const nextManualDeferred = patch.manualDeferred ?? active.manualDeferred
  if (
    snapshot.available &&
    snapshot.running === nextRunning &&
    snapshot.manualDeferred === nextManualDeferred
  ) {
    return
  }
  active.running = nextRunning
  active.manualDeferred = nextManualDeferred
  rebuild()
  emit()
}

export const clearSyncController = (controller: SyncController): void => {
  if (active !== controller) return
  setSyncController(null)
}

export const subscribeSyncController = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const getSyncControllerSnapshot = (): SyncControllerSnapshot => snapshot

// Punto de entrada único para pedir un ciclo manual desde fuera de «Más»: el botón
// «Sincronizar ahora»/«Reintentar» y la primera subida de U7 (tras encolar el
// bootstrap) llaman acá. U6 no encola datos existentes por su cuenta.
export const requestSyncNow = (): void => {
  active?.syncNow()
}

export const requestRetryFailed = (): void => {
  active?.retryFailed()
}
