// Reset de fábrica (F112, 112.1): devuelve la app a estado de instalación limpia.
// El orden importa (D4): notificaciones → widget en vivo → Dexie → copias previas → stores en memoria → storage → reload.
// Dependencias inyectables (patrón workoutDeletion): los tests las sustituyen por dobles.
import { db } from '@/data/repositories/dexie/db'
import { NOTIFICATION_IDS } from '@/domain/notifications'
import { REST_NOTIFICATION_ID } from '@/domain/restAlert'
import { PLANNER_STORAGE_KEY, ROUTINE_DRAFT_STORAGE_KEY } from '@/domain/storageKeys'
import { clearLiveStepsData } from './liveStepsBridge'
import { getLocalNotificationsBackend } from './localNotificationsBackend'
import { deleteAllSnapshots } from './migrationSnapshot'

// Notificaciones del OS que el reset cancela: descanso (9601) + recordatorios (9602–9604).
export const RESET_NOTIFICATION_IDS: readonly number[] = [
  REST_NOTIFICATION_ID,
  ...Object.values(NOTIFICATION_IDS),
]

// Claves que sobreviven a IndexedDB y no deben sobrevivir al reset (spec §4.3.4).
export const RESET_LOCAL_STORAGE_KEYS: readonly string[] = [
  'gymLab-activeWorkout',
  'gymlab-goals',
  'gymlab-equipment',
  'gymlab.theme',
  'gymlab.palette',
  'gymlab.recentCalculators',
  'gymlab-pending-photo-angle',
  ROUTINE_DRAFT_STORAGE_KEY,
  PLANNER_STORAGE_KEY,
]

export const RESET_SESSION_STORAGE_KEYS: readonly string[] = ['gymLab-preloadReload']

// Tabla mínima que el wipe necesita; db.tables las expone en runtime (nunca
// ALL_TABLES, que es la lista del backup y puede estar desactualizada).
export interface ResetTable {
  name: string
  clear: () => Promise<void>
}

export interface FactoryResetDeps {
  cancelNotifications: (ids: readonly number[]) => Promise<void>
  resetStores: () => void
  transaction: (scope: () => Promise<void>) => Promise<void>
  getTables: () => readonly ResetTable[]
  // Copias previas a migraciones (GymLabBackup): base aparte que la transacción no cubre.
  deleteBackups: () => Promise<void>
  clearStorage: () => void
  reload: () => void
}

// El reset de stores es orquestación de UI: lo inyecta el composition root
// (app/resetStores) para que data no dependa de store (F144.4).
export type FactoryResetDataDeps = Omit<FactoryResetDeps, 'resetStores'>

// Best-effort por paso (112.followups-3): con la DB ya wipeada, un paso que lanza
// no debe abortar el wipe — quedar a mitad de camino es peor que un paso fallido.
const bestEffort = (step: () => void): void => {
  try {
    step()
  } catch {
    // el wipe continúa.
  }
}

export const defaultDeps: FactoryResetDataDeps = {
  cancelNotifications: async (ids) => {
    // Best-effort total (R3-NOTIFY-BACKEND): si el backend no se puede adquirir
    // (o un cancel falla), el reset no se aborta — mismo criterio que clearStorage.
    try {
      const backend = await getLocalNotificationsBackend()
      await Promise.allSettled(ids.map((id) => backend.cancel(id)))
    } catch {
      // sin backend no hay notificaciones que cancelar.
    }
  },
  // Una única transacción rw sobre TODAS las tablas reales de Dexie.
  transaction: (scope) => db.transaction('rw', db.tables, scope),
  getTables: () => db.tables.map((table) => ({ name: table.name, clear: () => table.clear() })),
  deleteBackups: () => deleteAllSnapshots(),
  clearStorage: () => {
    // Best-effort (R3-CLEAR-STORAGE-RELOAD): con la DB ya wipeada, un storage que lanza
    // no puede bloquear el reload del paso 5 — quedar a mitad de camino es peor que
    // terminar con alguna clave sin limpiar.
    bestEffort(() => {
      for (const key of RESET_LOCAL_STORAGE_KEYS) window.localStorage.removeItem(key)
    })
    bestEffort(() => {
      for (const key of RESET_SESSION_STORAGE_KEYS) window.sessionStorage.removeItem(key)
    })
  },
  reload: () => window.location.replace('/'),
}

// Ejecuta el wipe completo en el orden congelado. Un fallo de la transacción se
// propaga sin tocar nada más: los stores en memoria se resetean recién DESPUÉS
// del wipe (R3-PARTIAL-WIPE), así que la UI puede reintentar desde el mismo estado.
export const performFactoryReset = async (deps: FactoryResetDeps): Promise<void> => {
  // 1) Notificaciones del OS: una alerta pendiente no debe sonar tras el reset.
  await deps.cancelNotifications(RESET_NOTIFICATION_IDS)
  // 1b) Widget en vivo (F135.5, S7): apagado nativo y borrado de sus datos (servicio,
  //     suscripción, enabled=false, lecturas del sensor y total en vivo del widget).
  //     Best-effort: un fallo del puente no puede abortar el wipe.
  try {
    await clearLiveStepsData()
  } catch {
    // sin plugin o fallo nativo: el reset continúa.
  }
  // 2) Dexie: una sola transacción sobre db.tables (las 28 del schema). Si falla,
  //    nada quedó a medias todavía (los stores se resetean después).
  await deps.transaction(async () => {
    for (const table of deps.getTables()) {
      await table.clear()
    }
  })
  // 2b) Copias previas a migraciones (F148.7 Q10): otra base de IndexedDB. Best-effort y
  //     con tope de tiempo: si otra pestaña la tiene abierta, el borrado quedaría esperando
  //     y el reset no puede colgarse con la DB principal ya wipeada. Un fallo o el tope se
  //     registran y el wipe continúa.
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      deps.deleteBackups(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('deleteBackups timed out after 3000 ms')), 3000)
      }),
    ])
  } catch (error) {
    console.error('No se pudieron borrar las copias previas a la actualización', error)
  } finally {
    clearTimeout(timer)
  }
  // 3) Stores en memoria: recién con la DB wipeada — un fallo de la transacción no
  //    los toca a medias, y ningún writer diferido repuebla storage o Dexie. Cada
  //    store va best-effort (112.followups-3): un fallo no bloquea los pasos 4–5.
  deps.resetStores()
  // 4) Claves de localStorage/sessionStorage que Dexie no toca.
  deps.clearStorage()
  // 5) Reload: providers.boot() re-siembra y el onboarding vuelve solo (spec §4.3.5).
  deps.reload()
}
