// Fase 160 Ola 2: orquestación movida a data/maintenance (07a D5).
// Reset de fábrica (F112, 112.1) + F148.8: con cuenta borra todo lo local y cierra
// sesión (tras subir y confirmar); sin cuentas conserva exactamente el flujo previo.
// El orden importa: comprobar → (con sesión) subir/confirmar → marcar → cerrar sesión
// → notificaciones/widget/pulso → Dexie → copias → otras bases → stores → storage →
// limpiar marcador → reload.
// Dependencias inyectables (patrón workoutDeletion): los tests las sustituyen por dobles.
import { NOTIFICATION_IDS } from '@/domain/notifications'
import { REST_NOTIFICATION_ID } from '@/domain/restAlert'
import { isAccountDbName } from '@/domain/accountDb'
import {
  RESET_LOCAL_STORAGE_KEYS,
  RESET_SESSION_STORAGE_KEYS,
} from '@/contracts/storage'
import { dexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { db } from '@/data/repositories/dexie/db'
import { clearLiveStepsData } from '@/data/liveStepsBridge'
import { getLocalNotificationsBackend } from '@/data/localNotificationsBackend'
import { invalidateLiveHeartRateCaptureStorage } from '@/lib/liveHeartRateCaptureStorage'
import { waitAtMost } from '@/lib/waitAtMost'
import type { MaintenancePort, MaintenanceTableName, MaintenanceTx } from './port'
import { deleteAllSnapshots } from './snapshot'
import { clearResetStorage, markResetInProgress, clearResetInProgress } from './resetStorage'
import { clearResetJournal, newResetId, sealStorage, writeResetJournal } from './resetJournal'
import {
  defaultResetUploadPort,
  type ResetUploadOutcome,
  type ResetUploadPort,
} from './resetUpload'
import { clearSupabaseSession,
  readResetSession,
  signOutAndClearSession,
  type ResetSession,
} from '@/data/accountReset'
import { hasOtherAccountUnsyncedData } from '@/data/accountDbInspection'
import { wipeGymLabDatabases } from './wipeDatabases'

// Notificaciones del OS que el reset cancela: descanso (9601) + recordatorios (9602–9604).
export const RESET_NOTIFICATION_IDS: readonly number[] = [
  REST_NOTIFICATION_ID,
  ...Object.values(NOTIFICATION_IDS),
]

// Claves que sobreviven a IndexedDB y no deben sobrevivir al reset (spec §4.3.4):
// derivadas de STORAGE_KEY_POLICY en contracts/storage (Fase 160 T6/T8). Se re-exportan
// desde acá para conservar el contrato con los consumidores y tests del reset.
export { RESET_LOCAL_STORAGE_KEYS, RESET_SESSION_STORAGE_KEYS }

// Tabla mínima que el wipe necesita; db.tables las expone en runtime (nunca
// ALL_TABLES, que es la lista del backup y puede estar desactualizada).
export interface ResetTable {
  name: string
  clear: () => Promise<void>
}

export type FactoryResetResult =
  | { status: 'done' }
  | { status: 'blocked'; reason: FactoryResetBlockedReason }
  | { status: 'needs-confirmation'; reason: 'other-accounts-unsynced' }

export type FactoryResetBlockedReason = 'upload-unavailable' | 'upload-offline' | 'upload-failed'

export interface FactoryResetOptions {
  // Segunda confirmación explícita cuando otra cuenta tiene datos sin subir (S4).
  confirmOtherAccounts?: boolean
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
  // F148.8: opcionales para no romper los dobles históricos (sin cuentas => flujo previo).
  readSession?: () => Promise<ResetSession>
  ensureUploaded?: ResetUploadPort
  hasOtherUnsyncedData?: (activeAccountId: string | null) => Promise<boolean>
  beginWipe?: () => unknown
  signOutSession?: () => Promise<void>
  wipeDatabases?: () => Promise<void>
  // Quita la sesión guardada aunque no se haya detectado (D2: Keystore sin marcas locales).
  clearStoredSession?: () => Promise<void>
  endWipe?: () => unknown
  // Reset abortado sin borrar nada: quita las marcas sin dejar nada por completar.
  cancelWipe?: () => unknown
}

// El reset de stores es orquestación de UI: lo inyecta el composition root
// (store/resetStores) para que data no dependa de store (F144.4).
export type FactoryResetDataDeps = Omit<FactoryResetDeps, 'resetStores'>

// El desvinculado de Bluetooth es diferido; si su chunk no carga, el reset sigue
// igual después de esta espera acotada.
export const RESET_HEART_RATE_UNPAIR_WAIT_MS = 1000

const NO_SESSION: ResetSession = { activeAccountId: null, sessionActive: false }

// Best-effort por paso (112.followups-3): con la DB ya wipeada, un paso que lanza
// no debe abortar el wipe — quedar a mitad de camino es peor que un paso fallido.
const bestEffort = (step: () => void): void => {
  try {
    step()
  } catch {
    // el wipe continúa.
  }
}

export const createFactoryResetDefaultDeps = (
  port: MaintenancePort,
): FactoryResetDataDeps => {
  let currentTx: MaintenanceTx | undefined
  let currentTables: readonly MaintenanceTableName[] = []
  return {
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
    transaction: async (scope) => {
      const tables = port.tables
      // El reset borra la base entera, incluida la cola de sync: no hay nada que
      // sincronizar y los hooks no deben dejar tombstones mientras se vacía.
      await port.write(
        tables,
        async (tx) => {
          currentTx = tx
          currentTables = tables
          try {
            await scope()
          } finally {
            currentTx = undefined
            currentTables = []
          }
        },
        { restore: true },
      )
    },
    getTables: () => {
      const tx = currentTx
      if (!tx) return []
      return currentTables.map((name) => ({ name, clear: () => tx.table(name).clear() }))
    },
    deleteBackups: () => deleteAllSnapshots(),
    clearStorage: () => {
      // Best-effort (R3-CLEAR-STORAGE-RELOAD): con la DB ya wipeada, un storage que lanza
      // no puede bloquear el reload del paso 5 — quedar a mitad de camino es peor que
      // terminar con alguna clave sin limpiar.
      bestEffort(() => clearResetStorage())
    },
    reload: () => window.location.replace('/'),
    readSession: () => readResetSession(),
    ensureUploaded: defaultResetUploadPort,
    hasOtherUnsyncedData: (activeAccountId) => hasOtherAccountUnsyncedData(activeAccountId),
    beginWipe: async () => {
      markResetInProgress()
      try {
        await writeResetJournal({ id: newResetId(), phase: 'wiping', names: [] })
      } catch (error) {
        clearResetInProgress()
        throw error
      }
    },
    signOutSession: () => signOutAndClearSession(),
    wipeDatabases: async () => {
      const activeName = port.dbName ?? null
      if (activeName && isAccountDbName(activeName)) {
        // La base de la cuenta activa se vació en la transacción: se cierra la conexión
        // propia para borrarla también como archivo, salvo que otra pestaña la bloquee
        // (en ese caso ya quedó vacía).
        if (port.dbName === db.name && db.isOpen()) db.close()
        await wipeGymLabDatabases({ activeDbName: activeName, includeActive: true })
        return
      }
      await wipeGymLabDatabases({ activeDbName: activeName, includeActive: false })
    },
    clearStoredSession: () => clearSupabaseSession(),
    endWipe: async () => {
      clearResetInProgress()
      const id = newResetId()
      sealStorage(id)
      await writeResetJournal({ id, phase: 'settling', names: [] })
    },
    cancelWipe: async () => {
      clearResetInProgress()
      await clearResetJournal()
    },
  }
}

export const defaultDeps: FactoryResetDataDeps = createFactoryResetDefaultDeps(dexieMaintenance)

// Ejecuta el reset completo y devuelve el resultado para la UI. Un fallo antes de
// borrar (subida sin confirmar, fallo de sesión/marcador) no toca datos ni sesión.
export const runFactoryReset = async (
  deps: FactoryResetDeps,
  options: FactoryResetOptions = {},
): Promise<FactoryResetResult> => {
  const session = deps.readSession ? await deps.readSession() : NO_SESSION
  if (session.sessionActive) {
    const upload = deps.ensureUploaded ?? defaultResetUploadPort
    const outcome: ResetUploadOutcome = await upload()
    if (outcome !== 'confirmed') {
      return { status: 'blocked', reason: `upload-${outcome}` as FactoryResetBlockedReason }
    }
  }
  const hasOther = deps.hasOtherUnsyncedData
    ? await deps.hasOtherUnsyncedData(session.activeAccountId)
    : false
  if (hasOther && options.confirmOtherAccounts !== true) {
    return { status: 'needs-confirmation', reason: 'other-accounts-unsynced' }
  }

  // El marcador se escribe antes del primer borrado (sesión incluida) y se limpia
  // último. Si no se puede escribir, no se borra nada.
  const beginWipe = deps.beginWipe
  const endWipe = deps.endWipe
  await beginWipe?.()
  let committed = false
  try {
    if (session.sessionActive && deps.signOutSession) {
      await deps.signOutSession()
    }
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
    // 1c) Pulso en vivo (F161 T8b): olvida el dispositivo Bluetooth vinculado.
    //     Chunk diferido y best-effort: un fallo o un chunk que no carga nunca
    //     aborta ni cuelga el wipe.
    await waitAtMost(
      import('@/data/liveHeartRateBridge')
        .then(({ clearLiveHeartRatePairing }) => clearLiveHeartRatePairing())
        .catch(() => undefined),
      RESET_HEART_RATE_UNPAIR_WAIT_MS,
    )
    // 2) Dexie: una sola transacción sobre db.tables (las 37 del schema). Si falla, nada
    //    quedó a medias todavía (los stores se resetean después).
    await deps.transaction(async () => {
      for (const table of deps.getTables()) {
        await table.clear()
      }
    })
    committed = true
    // 2a) Pulso en vivo: invalida la captura y su época antes de seguir; un volcado
    //     tardío de un servicio viejo ya no puede reescribir la clave tras el wipe.
    bestEffort(() => invalidateLiveHeartRateCaptureStorage())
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
    // 2c) F148.8: bases de otras cuentas, base anónima si la activa es una cuenta y
    //     copias restantes; se vacían por tablas aunque deleteDatabase esté bloqueado.
    if (deps.wipeDatabases) await deps.wipeDatabases()
    if (deps.clearStoredSession) await deps.clearStoredSession()
    // 3) Stores en memoria: recién con la DB wipeada — un fallo de la transacción no
    //    los toca a medias, y ningún writer diferido repuebla storage o Dexie. Cada
    //    store va best-effort (112.followups-3): un fallo no bloquea los pasos 4–5.
    deps.resetStores()
    // 4) Claves de localStorage/sessionStorage que Dexie no toca.
    deps.clearStorage()
    // 4b) Segunda invalidación tras el barrido: si algo volcó entre medio, se borra
    //     y la época sigue subiendo para bloquear writers rezagados.
    bestEffort(() => invalidateLiveHeartRateCaptureStorage())
    // 4c) El marcador se limpia último, justo antes de recargar.
    await endWipe?.()
    // 5) Reload: providers.boot() re-siembra y el onboarding vuelve solo (spec §4.3.5).
    deps.reload()
    return { status: 'done' }
  } catch (error) {
    // Sin nada borrado no hay nada que completar: se quita el marcador para que el
    // próximo arranque no borre lo que el usuario siga registrando.
    if (!committed) {
      try {
        await (deps.cancelWipe ?? endWipe)?.()
      } catch {
        // Se informa el error original.
      }
      throw error
    }
    // Con la base activa ya vacía, seguir en esta pantalla mezclaría datos nuevos con un
    // borrado a medias: se recarga y el arranque completa lo que falta.
    console.error('El reset se completará al arrancar', error)
    bestEffort(() => deps.resetStores())
    deps.reload()
    return { status: 'done' }
  }
}

// Compatibilidad histórica: resuelve undefined en el camino exitoso (los tests
// previos lo fijan); la UI usa `runFactoryReset` para distinguir bloqueos.
export const performFactoryReset = async (
  deps: FactoryResetDeps,
  options?: FactoryResetOptions,
): Promise<void> => {
  await runFactoryReset(deps, options)
}
