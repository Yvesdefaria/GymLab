// F161 T8b: suscripción al servicio de pulso en vivo y ciclo de vida por pantalla.
// Solo el componente suscriptor se repinta con cada bpm; la página no se suscribe.
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { isNative, onAppStateChange } from '@/platform'
import { liveHeartRateService } from '@/data/liveHeartRateService'
import { guardUserDataWrite } from '@/data/readOnlyGuard'
import type {
  LiveConnectedList,
  LiveConnectedPairResult,
  LiveHeartRatePairResult,
  LiveHeartRateSnapshot,
} from '@/domain/liveHeartRate'

const subscribeSnapshot = (onStoreChange: () => void): (() => void) =>
  liveHeartRateService.subscribe(() => onStoreChange())

const getSnapshot = (): LiveHeartRateSnapshot => liveHeartRateService.getSnapshot()

const useSnapshot = (): LiveHeartRateSnapshot =>
  useSyncExternalStore(subscribeSnapshot, getSnapshot, getSnapshot)

const isDocumentVisible = (): boolean =>
  typeof document === 'undefined' || document.visibilityState !== 'hidden'

// Arranca el sondeo mientras el componente está montado y visible; en segundo
// plano o al desmontar detiene timers y conexión (el hueco queda en la curva).
const useLiveConsumer = (
  mode: 'workout' | 'test',
  startedAt?: string | null,
): void => {
  useEffect(() => {
    if (mode === 'workout' && !startedAt) return undefined
    let active = true
    const start = (): void => {
      if (!active || !isDocumentVisible()) return
      if (mode === 'workout') {
        if (!startedAt) return
        void liveHeartRateService.startWorkout(startedAt).catch(() => undefined)
      } else {
        void liveHeartRateService.startTest().catch(() => undefined)
      }
    }
    const stop = (): void => {
      if (mode === 'workout' && startedAt) {
        void liveHeartRateService.stopWorkout(startedAt).catch(() => undefined)
      } else if (mode === 'test') {
        void liveHeartRateService.stopTest().catch(() => undefined)
      } else {
        void liveHeartRateService.stop().catch(() => undefined)
      }
    }
    start()
    const onVisibility = (): void => {
      if (isDocumentVisible()) start()
      else stop()
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
    }
    let appListener: Promise<{ remove: () => Promise<void> | void } | null> | null = null
    if (isNative()) {
      appListener = onAppStateChange(({ isActive }) => {
        if (isActive) start()
        else stop()
      }).catch(() => null)
    }
    return () => {
      active = false
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
      void appListener
        ?.then((handle) => handle?.remove())
        .catch(() => undefined)
      stop()
    }
  }, [mode, startedAt])
}

export interface UseLiveHeartRateWorkoutResult {
  snapshot: LiveHeartRateSnapshot
  reconnect: () => Promise<void>
}

export const useLiveHeartRateWorkout = (
  startedAt: string | null,
): UseLiveHeartRateWorkoutResult => {
  const snapshot = useSnapshot()
  useLiveConsumer('workout', startedAt)
  const reconnect = useCallback(async (): Promise<void> => {
    try {
      await liveHeartRateService.reconnect()
    } catch {
      // El estado lo publica el servicio; el toque no explota.
    }
  }, [])
  return { snapshot, reconnect }
}

export interface UseLiveHeartRateTestResult {
  snapshot: LiveHeartRateSnapshot
  pair: (showAll: boolean) => Promise<LiveHeartRatePairResult | null>
  listConnectedDevices: () => Promise<LiveConnectedList | null>
  pairConnected: (ref: string) => Promise<LiveConnectedPairResult | null>
  unpair: () => Promise<boolean>
  reconnect: () => Promise<void>
}

export const useLiveHeartRateTest = (): UseLiveHeartRateTestResult => {
  const snapshot = useSnapshot()
  useLiveConsumer('test')

  const pair = useCallback(async (showAll: boolean): Promise<LiveHeartRatePairResult | null> => {
    if (!guardUserDataWrite()) return null
    const result = await liveHeartRateService.pairDevice(showAll)
    if (result.result === 'paired') {
      try {
        await liveHeartRateService.startTest()
      } catch {
        // El estado del servicio refleja si la conexión de prueba arrancó.
      }
    }
    return result
  }, [])

  const listConnectedDevices = useCallback(async (): Promise<LiveConnectedList | null> => {
    return liveHeartRateService.listConnectedDevices()
  }, [])

  const pairConnected = useCallback(
    async (ref: string): Promise<LiveConnectedPairResult | null> => {
      if (!guardUserDataWrite()) return null
      const result = await liveHeartRateService.pairConnected(ref)
      if (result.result === 'paired') {
        try {
          await liveHeartRateService.startTest()
        } catch {
          // El estado del servicio refleja si la conexión de prueba arrancó.
        }
      }
      return result
    },
    [],
  )

  const unpair = useCallback(async (): Promise<boolean> => {
    if (!guardUserDataWrite()) return false
    await liveHeartRateService.unpairDevice()
    return true
  }, [])

  const reconnect = useCallback(async (): Promise<void> => {
    try {
      await liveHeartRateService.reconnect()
    } catch {
      // El estado lo publica el servicio.
    }
  }, [])

  return { snapshot, pair, listConnectedDevices, pairConnected, unpair, reconnect }
}
