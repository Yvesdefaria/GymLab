// Hooks de wearables para T5 (Fase 161): overview de la pantalla Reloj y pulso por
// workout. Los componentes no tocan data; los hooks leen por consultas y acciones
// del servicio, y respetan la guardia de solo lectura.
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  getLastWearableResult,
  getWearableStatus,
  subscribeWearableResults,
  subscribeWearableStatus,
  wearableService,
  type WearableSyncResult,
} from '@/data/wearableService'
import {
  loadWearablesOverview,
  loadWorkoutHeartRate,
  type WorkoutHeartRateView,
} from '@/data/wearableQueries'
import { guardUserDataWrite, isUserDataReadOnly } from '@/data/readOnlyGuard'
import type {
  WearableDataType,
  WearableOutcome,
  WearablePermissions,
  WearableStatus,
  WearablesOverviewData,
} from '@/domain/wearables'

const subscribeStatus = (onStoreChange: () => void): (() => void) =>
  subscribeWearableStatus(() => onStoreChange())

const getStatusSnapshot = (): WearableStatus => getWearableStatus()

// Fase 161 T4: el host de salud reutiliza este disparador diferido para el sync
// wearable en arranque/foreground, solo si el usuario ya conectó alguna vez.
export const runWearableAutoSync = (
  kind: 'startup' | 'foreground',
): Promise<void> =>
  kind === 'startup' ? wearableService.runStartup() : wearableService.runForeground()

const subscribeResults = (onStoreChange: () => void): (() => void) =>
  subscribeWearableResults(() => onStoreChange())

const getLastResultSnapshot = (): WearableSyncResult | null => getLastWearableResult()

const EMPTY_PERMISSIONS: WearablePermissions = {
  heartRate: false,
  sleep: false,
  restingHeartRate: false,
  exercise: false,
  calories: false,
}

export const EMPTY_WEARABLES_OVERVIEW: WearablesOverviewData = {
  latestSession: null,
  lastSleep: null,
  restingHeartRate: null,
  unmatchedWatchSessions: [],
  sourceLabel: null,
  lastUpdatedAt: null,
}

export interface UseWearablesOverviewResult extends WearablesOverviewData {
  status: WearableStatus
  // El servicio arranca en notConnected; hasta el primer resultado no se puede
  // afirmar qué permisos faltan (S4/S7).
  statusKnown: boolean
  loading: boolean
  readOnly: boolean
  permissions: WearablePermissions
  outcomes: Record<WearableDataType, WearableOutcome> | null
  connect: () => Promise<void>
  refresh: () => Promise<void>
  openHealthConnectSettings: () => Promise<void>
  openPlayStore: () => Promise<void>
}

export const useWearablesOverview = (): UseWearablesOverviewResult => {
  const status = useSyncExternalStore(subscribeStatus, getStatusSnapshot)
  const lastResult = useSyncExternalStore(subscribeResults, getLastResultSnapshot)
  const data = useLiveQuery(() => loadWearablesOverview(), [])

  useEffect(() => {
    if (!isUserDataReadOnly()) void wearableService.refresh().catch(() => undefined)
  }, [])

  const connect = useCallback(async (): Promise<void> => {
    if (!guardUserDataWrite()) return
    try {
      await wearableService.connect()
    } catch {
      // El estado y los resultados los publica el servicio; el botón no explota.
    }
  }, [])

  const refresh = useCallback(async (): Promise<void> => {
    if (isUserDataReadOnly()) return
    try {
      await wearableService.refresh()
    } catch {
      // Igual que connect: el fallo queda en el resultado del servicio.
    }
  }, [])

  const openHealthConnectSettings = useCallback(async (): Promise<void> => {
    try {
      await wearableService.openHealthConnectSettings()
    } catch {
      // Sin actividad de ajustes disponible: la vista sigue usable.
    }
  }, [])

  const openPlayStore = useCallback(async (): Promise<void> => {
    try {
      await wearableService.showHealthConnectInPlayStore()
    } catch {
      // Sin Play Store disponible: la vista sigue usable.
    }
  }, [])

  return {
    ...(data ?? EMPTY_WEARABLES_OVERVIEW),
    status,
    statusKnown: lastResult !== null,
    loading: data === undefined,
    readOnly: isUserDataReadOnly(),
    permissions: lastResult?.permissions ?? EMPTY_PERMISSIONS,
    outcomes: lastResult?.outcomes ?? null,
    connect,
    refresh,
    openHealthConnectSettings,
    openPlayStore,
  }
}

export interface UseWorkoutHeartRateResult extends WorkoutHeartRateView {
  status: WearableStatus
  loading: boolean
  refresh: () => Promise<void>
}

const EMPTY_WORKOUT_VIEW: WorkoutHeartRateView = {
  heartRate: null,
  watchCalories: null,
  watchSession: null,
}

export const useWorkoutHeartRate = (
  workoutId: number | null | undefined,
): UseWorkoutHeartRateResult => {
  const status = useSyncExternalStore(subscribeStatus, getStatusSnapshot)
  const data = useLiveQuery(
    () => (workoutId == null ? Promise.resolve(EMPTY_WORKOUT_VIEW) : loadWorkoutHeartRate(workoutId)),
    [workoutId],
  )
  const refresh = useCallback(async (): Promise<void> => {
    if (isUserDataReadOnly()) return
    try {
      await wearableService.refresh()
    } catch {
      // El fallo queda en el resultado del servicio; el bloque sigue usable.
    }
  }, [])
  if (workoutId == null) {
    return { ...EMPTY_WORKOUT_VIEW, status, loading: false, refresh }
  }
  return {
    ...(data ?? EMPTY_WORKOUT_VIEW),
    status,
    loading: data === undefined,
    refresh,
  }
}
