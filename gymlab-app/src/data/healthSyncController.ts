// Controlador global del sync de pasos de salud (F108): estado único compartido por
// AppShell y /pasos, un solo pedido de permiso al arrancar y refresh sin diálogo.
// Fase 160 Ola 2 (T5/S3, 07c H2/H10): fábrica inyectable createHealthSync con una
// instancia por defecto y adaptadores para los consumidores actuales; sin estado
// mutable de módulo fuera de la instancia (reset para tests).
import { isNative } from '@/platform'
import { getHealthBridge, type HealthBridge } from './healthBridge'
import {
  getHealthBackgroundStatus,
  requestHealthBackgroundRead,
  type HealthBackgroundResult,
} from './healthBackgroundBridge'
import {
  getBackgroundPromptState,
  setBackgroundPromptState,
} from './healthBackgroundPreference'
import {
  syncStepsFromHealth,
  type SyncMode,
  type SyncResult,
  type SyncStatus,
} from './stepsSync'
import { metaRepo } from '@/data/repositories/facades/meta'
import type { MetaRepository } from '@/data/repositories/types'
import {
  nextBackgroundPromptAction,
  type BackgroundPromptState,
} from '@/domain/healthBackgroundPrompt'
import { META_KEYS } from '@/domain/metaKeys'

export type HealthSyncStatus = 'idle' | 'syncing' | 'granted' | 'denied' | 'unavailable' | 'error'

export const HEALTH_PERMISSION_ASKED_KEY = META_KEYS.healthPermissionAskedAt

export const mapSyncStatus = (status: SyncStatus): HealthSyncStatus =>
  status === 'synced' ? 'granted' : status

// Decisión pura del arranque: con permiso → sync silenciosa; sin permiso y sin pedido
// previo → pedir UNA vez; sin permiso y ya pedido → nada (el reintento es manual).
export const startupAction = (
  available: boolean,
  granted: boolean,
  askedAt: string,
): 'sync' | 'ask' | 'none' => {
  if (!available) return 'none'
  if (granted) return 'sync'
  return askedAt ? 'none' : 'ask'
}

export interface HealthSyncDeps {
  isNative?: () => boolean
  getBridge?: () => Promise<HealthBridge>
  syncSteps?: (bridge: HealthBridge | undefined, mode: SyncMode) => Promise<SyncResult>
  meta?: Pick<MetaRepository, 'getJson' | 'setJson'>
  getBackgroundStatus?: () => Promise<HealthBackgroundResult>
  requestBackgroundRead?: () => Promise<HealthBackgroundResult>
  getBackgroundPrompt?: () => Promise<BackgroundPromptState>
  setBackgroundPrompt?: (state: BackgroundPromptState) => Promise<void>
}

export interface HealthSyncInstance {
  getStatus(): HealthSyncStatus
  subscribe(listener: (status: HealthSyncStatus) => void): () => void
  subscribeSyncResult(listener: (result: SyncResult) => void): () => void
  refresh(): Promise<void>
  connect(): Promise<void>
  runStartup(): Promise<void>
  reset(): void
}

export const createHealthSync = (overrides: HealthSyncDeps = {}): HealthSyncInstance => {
  const deps = {
    isNative: overrides.isNative ?? isNative,
    getBridge: overrides.getBridge ?? getHealthBridge,
    syncSteps:
      overrides.syncSteps ??
      ((bridge: HealthBridge | undefined, mode: SyncMode) => syncStepsFromHealth(bridge, mode)),
    meta: overrides.meta ?? metaRepo,
    getBackgroundStatus: overrides.getBackgroundStatus ?? getHealthBackgroundStatus,
    requestBackgroundRead: overrides.requestBackgroundRead ?? requestHealthBackgroundRead,
    getBackgroundPrompt: overrides.getBackgroundPrompt ?? getBackgroundPromptState,
    setBackgroundPrompt: overrides.setBackgroundPrompt ?? setBackgroundPromptState,
  }

  let status: HealthSyncStatus = 'idle'
  // Una sola promesa en vuelo: los disparos simultáneos (página, arranque, foreground)
  // comparten la misma sync en vez de solaparse. El modo importa para el dedupe:
  // un interactive nunca comparte un auto en vuelo (se saltearía el diálogo de permiso).
  let inFlight: Promise<void> | null = null
  let inFlightMode: SyncMode | null = null
  const listeners = new Set<(status: HealthSyncStatus) => void>()
  // Suscriptores internos del resultado (stepsService notifica escrituras de sync).
  const syncResultListeners = new Set<(result: SyncResult) => void>()

  const setStatus = (next: HealthSyncStatus): void => {
    if (next === status) return
    status = next
    for (const listener of listeners) listener(next)
  }

  const getStatus = (): HealthSyncStatus => status

  const subscribe = (listener: (status: HealthSyncStatus) => void): (() => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  const subscribeSyncResult = (listener: (result: SyncResult) => void): (() => void) => {
    syncResultListeners.add(listener)
    return () => {
      syncResultListeners.delete(listener)
    }
  }

  const runSync = (mode: SyncMode, bridge?: HealthBridge, silent = false): Promise<void> => {
    if (inFlight) {
      // Un pedido interactivo NUNCA comparte una sync auto en vuelo: se saltearía el
      // diálogo y el tap del banner quedaría sin efecto (R3-001). Se espera a que
      // asiente —aunque rechace— y se re-ejecuta; el mismo modo sigue compartiendo la promesa.
      if (mode === 'interactive' && inFlightMode !== 'interactive') {
        return inFlight.catch(() => {}).then(() => runSync(mode, bridge, silent))
      }
      return inFlight
    }
    // `silent` omite el `syncing` transitorio: los ticks rápidos de /pasos no deben
    // hacer parpadear el banner en cada refresco.
    if (!silent) setStatus('syncing')
    inFlightMode = mode
    inFlight = (async () => {
      const active = bridge ?? (await deps.getBridge())
      return deps.syncSteps(active, mode)
    })()
      .then((result) => {
        setStatus(mapSyncStatus(result.status))
        for (const listener of syncResultListeners) {
          try {
            listener(result)
          } catch {
            // Un suscriptor interno de escrituras no puede alterar el resultado del sync.
          }
        }
      })
      .catch(() => setStatus('error'))
      .finally(() => {
        inFlight = null
        inFlightMode = null
      })
    return inFlight
  }

  // Modo auto: la página y el primer plano refrescan SIEMPRE sin abrir el diálogo.
  // Silencioso: la sync en curso no emite `syncing` (el estado final sí se publica).
  const refresh = (): Promise<void> => runSync('auto', undefined, true)

  // Tras un pedido concluido (concedido o denegado) se persiste el flag del arranque: un
  // reintento manual del banner también cierra la vía automática del próximo inicio.
  const persistAskedIfConcluded = async (): Promise<void> => {
    const result = getStatus()
    if (result === 'granted' || result === 'denied') {
      await deps.meta.setJson(HEALTH_PERMISSION_ASKED_KEY, new Date().toISOString())
    }
  }

  // Health Connect exige un permiso aparte para leer pasos con la app en background.
  // Este arranque solo pide UNA vez por instalación: el estado se persiste DESPUÉS del
  // pedido, así un "cancelar" no deja el permiso inalcanzable para siempre. La vía
  // explícita vive en Ajustes → Permisos y no depende de este flag.
  const ensureHealthBackgroundRead = async (): Promise<void> => {
    if (getStatus() !== 'granted') return
    try {
      const background = await deps.getBackgroundStatus()
      const prompt = await deps.getBackgroundPrompt()
      if (nextBackgroundPromptAction(background.available, background.granted, prompt) !== 'request') return
      await deps.requestBackgroundRead()
      // Persistir recién acá: si el puente falló, el próximo arranque reintenta.
      await deps.setBackgroundPrompt('asked')
    } catch {
      // El pedido es opcional: un fallo del puente no invalida el sync de pasos.
    }
  }

  // Modo interactive: solo el reintento explícito del banner puede pedir permiso.
  const connect = async (): Promise<void> => {
    await runSync('interactive')
    await persistAskedIfConcluded()
    await ensureHealthBackgroundRead()
  }

  // Arranque «usable» (onboarding ya fuera): consulta sin diálogo innecesario y pide una
  // única vez. El flag NO se persiste si el pedido falló, para reintentar el próximo inicio.
  const runStartup = async (): Promise<void> => {
    if (!deps.isNative()) {
      setStatus('unavailable')
      return
    }
    try {
      const bridge = await deps.getBridge()
      const available = await bridge.isAvailable()
      if (!available) {
        setStatus('unavailable')
        return
      }
      const granted = await bridge.checkPermission()
      const askedAt = await deps.meta.getJson<string>(HEALTH_PERMISSION_ASKED_KEY, '')
      const action = startupAction(available, granted, askedAt)
      if (action === 'sync') {
        await runSync('auto', bridge)
        await ensureHealthBackgroundRead()
        return
      }
      if (action === 'none') {
        setStatus('denied')
        return
      }
      // Si hay un sync auto en vuelo, esperarlo: el pedido interactivo NO puede compartir
      // esa promesa (se saltearía el diálogo y persistiría el flag sin pedir nunca).
      if (inFlight) await inFlight
      // Re-chequeo obligatorio tras la espera (R3-001): un reintento manual del banner pudo
      // conceder el permiso o ya haber concluido el pedido en esa ventana; pedir de nuevo
      // abriría un segundo diálogo de consentimiento.
      if (await bridge.checkPermission()) {
        await runSync('auto', bridge)
        await ensureHealthBackgroundRead()
        return
      }
      if (await deps.meta.getJson<string>(HEALTH_PERMISSION_ASKED_KEY, '')) {
        setStatus('denied')
        return
      }
      await runSync('interactive', bridge)
      await persistAskedIfConcluded()
      await ensureHealthBackgroundRead()
    } catch (error) {
      // El host lo llama con `void`: un fallo del ecosistema no debe quedar como rechazo
      // sin manejar ni romper la UI (degradación con reintento manual del banner).
      console.error('[healthSyncController] fallo en el arranque del sync de salud', error)
      setStatus('error')
    }
  }

  const reset = (): void => {
    status = 'idle'
    inFlight = null
    inFlightMode = null
    listeners.clear()
    syncResultListeners.clear()
  }

  return {
    getStatus,
    subscribe,
    subscribeSyncResult,
    refresh,
    connect,
    runStartup,
    reset,
  }
}

export const healthSync: HealthSyncInstance = createHealthSync()

export const getHealthSyncStatus = (): HealthSyncStatus => healthSync.getStatus()

export const subscribeHealthSync = (
  listener: (status: HealthSyncStatus) => void,
): (() => void) => healthSync.subscribe(listener)

export const subscribeHealthSyncResults = (
  listener: (result: SyncResult) => void,
): (() => void) => healthSync.subscribeSyncResult(listener)

export const refreshHealthSync = (): Promise<void> => healthSync.refresh()

// Modo interactive: solo el reintento explícito del banner puede pedir permiso.
export const connectHealthSync = (): Promise<void> => healthSync.connect()

export const runStartupHealthSync = (): Promise<void> => healthSync.runStartup()

export const resetHealthSyncController = (): void => healthSync.reset()
