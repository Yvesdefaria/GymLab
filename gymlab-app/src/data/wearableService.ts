// Servicio de wearables (Fase 161 T4): instancia única con estado de conexión,
// connect interactivo, sync auto sin diálogo y un solo vuelo. El host de arranque
// solo dispara si el usuario ya conectó alguna vez.
import { META_KEYS } from '@/domain/metaKeys'
import { getWearableBridge, type WearableBridge } from './wearableBridge'
import { wearableRepo, type WearableRepository } from '@/data/repositories/facades/wearables'
import { workoutRepo } from '@/data/repositories/facades/workouts'
import { metaRepo } from '@/data/repositories/facades/meta'
import type { MetaRepository, WorkoutRepository } from '@/data/repositories/types'
import {
  emptyPermissions,
  emptyWritten,
  outcomesWith,
  syncWearableData,
  WEARABLE_LAST_SYNC_META_KEY,
  type WearableSyncResult,
} from './wearableSync'
import {
  statusFromPermissions,
  type WearablePermissions,
  type WearableStatus,
} from '@/domain/wearables'

export { WEARABLE_LAST_SYNC_META_KEY }
export type { WearableSyncResult }

export const WEARABLE_CONNECTED_META_KEY = META_KEYS.wearableConnected

export type WearableSyncMode = 'auto' | 'interactive'

export interface WearableServiceDeps {
  getBridge?: () => Promise<WearableBridge>
  repo?: WearableRepository
  workouts?: Pick<WorkoutRepository, 'getAll'>
  meta?: Pick<MetaRepository, 'getJson' | 'setJson'>
  now?: () => number
}

export interface WearableService {
  getStatus(): WearableStatus
  getLastResult(): WearableSyncResult | null
  subscribe(listener: (status: WearableStatus) => void): () => void
  subscribeResults(listener: (result: WearableSyncResult) => void): () => void
  sync(mode?: WearableSyncMode): Promise<WearableSyncResult>
  refresh(): Promise<WearableSyncResult>
  connect(): Promise<WearableSyncResult>
  hasConnected(): Promise<boolean>
  openHealthConnectSettings(): Promise<void>
  showHealthConnectInPlayStore(): Promise<void>
  runStartup(): Promise<void>
  runForeground(): Promise<void>
  reset(): void
}

const anyGranted = (granted: WearablePermissions): boolean =>
  granted.heartRate ||
  granted.sleep ||
  granted.restingHeartRate ||
  granted.exercise ||
  granted.calories

const resultFor = (
  status: WearableStatus,
  permissions: WearablePermissions,
  outcome: 'error' | 'noPermission' | 'noData',
  lastSyncAt: string | null = null,
): WearableSyncResult => ({
  status,
  outcomes: outcomesWith(outcome),
  written: emptyWritten(),
  permissions: { ...permissions },
  range: null,
  lastSyncAt,
})

export const createWearableService = (
  overrides: WearableServiceDeps = {},
): WearableService => {
  const deps = {
    getBridge: overrides.getBridge ?? getWearableBridge,
    repo: overrides.repo ?? wearableRepo,
    workouts: overrides.workouts ?? workoutRepo,
    meta: overrides.meta ?? metaRepo,
    now: overrides.now ?? Date.now,
  }

  let status: WearableStatus = 'notConnected'
  let lastResult: WearableSyncResult | null = null
  let inFlight: Promise<WearableSyncResult> | null = null
  let inFlightMode: WearableSyncMode | null = null
  const listeners = new Set<(status: WearableStatus) => void>()
  const resultListeners = new Set<(result: WearableSyncResult) => void>()

  const setStatus = (next: WearableStatus): void => {
    if (next === status) return
    status = next
    for (const listener of listeners) listener(next)
  }

  const finish = (result: WearableSyncResult): WearableSyncResult => {
    lastResult = result
    setStatus(result.status)
    for (const listener of resultListeners) {
      try {
        listener(result)
      } catch {
        // Un suscriptor no puede tumbar el resultado del sync.
      }
    }
    return result
  }

  const markConnected = async (): Promise<void> => {
    try {
      const current = await deps.meta.getJson<boolean>(WEARABLE_CONNECTED_META_KEY, false)
      if (current !== true) await deps.meta.setJson(WEARABLE_CONNECTED_META_KEY, true)
    } catch {
      // El flag es para el host; un fallo local no invalida la lectura en curso.
    }
  }

  const execute = async (
    bridge: WearableBridge,
    health: { available: boolean; granted: WearablePermissions },
  ): Promise<WearableSyncResult> =>
    syncWearableData(
      {
        bridge,
        repo: deps.repo,
        workouts: deps.workouts,
        meta: deps.meta,
        nowMs: deps.now(),
      },
      health,
    )

  const performAuto = async (): Promise<WearableSyncResult> => {
    try {
      const bridge = await deps.getBridge()
      const health = await bridge.getStatus()
      if (health.available && anyGranted(health.granted)) await markConnected()
      return finish(await execute(bridge, health))
    } catch {
      return finish(resultFor(status, emptyPermissions(), 'error'))
    }
  }

  const performConnect = async (): Promise<WearableSyncResult> => {
    try {
      const bridge = await deps.getBridge()
      const initial = await bridge.getStatus()
      if (!initial.available) return finish(await execute(bridge, initial))
      let requested: { available: boolean; granted: WearablePermissions }
      try {
        requested = await bridge.requestPermissions()
      } catch {
        return finish(
          resultFor(statusFromPermissions(initial), initial.granted, 'error'),
        )
      }
      if (requested.available && anyGranted(requested.granted)) await markConnected()
      return finish(await execute(bridge, requested))
    } catch {
      return finish(resultFor(status, emptyPermissions(), 'error'))
    }
  }

  const enterFlight = (
    mode: WearableSyncMode,
    task: () => Promise<WearableSyncResult>,
  ): Promise<WearableSyncResult> => {
    if (inFlight) {
      if (mode === 'interactive' && inFlightMode !== 'interactive') {
        return inFlight
          .catch(() => undefined)
          .then(() => enterFlight(mode, task))
      }
      return inFlight
    }
    inFlightMode = mode
    const promise = task()
      .catch(() => finish(resultFor(status, emptyPermissions(), 'error')))
      .finally(() => {
        if (inFlight === promise) {
          inFlight = null
          inFlightMode = null
        }
      })
    inFlight = promise
    return promise
  }

  const refresh = (): Promise<WearableSyncResult> => enterFlight('auto', performAuto)
  const connect = (): Promise<WearableSyncResult> => enterFlight('interactive', performConnect)
  const sync = (mode: WearableSyncMode = 'auto'): Promise<WearableSyncResult> =>
    mode === 'interactive' ? connect() : refresh()

  const hasConnected = async (): Promise<boolean> => {
    try {
      return (await deps.meta.getJson<boolean>(WEARABLE_CONNECTED_META_KEY, false)) === true
    } catch {
      return false
    }
  }

  const openHealthConnectSettings = async (): Promise<void> => {
    const bridge = await deps.getBridge()
    await bridge.openHealthConnectSettings()
  }

  const showHealthConnectInPlayStore = async (): Promise<void> => {
    const bridge = await deps.getBridge()
    await bridge.showHealthConnectInPlayStore()
  }

  const runStartup = async (): Promise<void> => {
    try {
      if (!(await hasConnected())) return
      await refresh()
    } catch {
      // El host de arranque nunca debe romper la app ni el sync de pasos.
    }
  }

  const runForeground = async (): Promise<void> => {
    try {
      if (!(await hasConnected())) return
      await refresh()
    } catch {
      // Igual que el arranque: un fallo de salud no afecta el resto de la app.
    }
  }

  const reset = (): void => {
    status = 'notConnected'
    lastResult = null
    inFlight = null
    inFlightMode = null
    listeners.clear()
    resultListeners.clear()
  }

  return {
    getStatus: () => status,
    getLastResult: () => lastResult,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    subscribeResults: (listener) => {
      resultListeners.add(listener)
      return () => {
        resultListeners.delete(listener)
      }
    },
    sync,
    refresh,
    connect,
    hasConnected,
    openHealthConnectSettings,
    showHealthConnectInPlayStore,
    runStartup,
    runForeground,
    reset,
  }
}

export const wearableService: WearableService = createWearableService()

export const getWearableStatus = (): WearableStatus => wearableService.getStatus()
export const getLastWearableResult = (): WearableSyncResult | null =>
  wearableService.getLastResult()
export const subscribeWearableStatus = (
  listener: (status: WearableStatus) => void,
): (() => void) => wearableService.subscribe(listener)
export const subscribeWearableResults = (
  listener: (result: WearableSyncResult) => void,
): (() => void) => wearableService.subscribeResults(listener)
export const refreshWearables = (): Promise<WearableSyncResult> => wearableService.refresh()
export const connectWearables = (): Promise<WearableSyncResult> => wearableService.connect()
export const runStartupWearables = (): Promise<void> => wearableService.runStartup()
export const runForegroundWearables = (): Promise<void> => wearableService.runForeground()
export const resetWearableService = (): void => wearableService.reset()
