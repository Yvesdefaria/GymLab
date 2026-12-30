// F150 U6 (S5–S7): estado reactivo de la línea de sincronización de «Más». Lee la
// outbox y syncState con liveQuery (sin sondeo) y el puente del programador; deriva
// la vista con domain/syncStatus. Refresca «hace N min» mientras la app está visible.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { computeSyncStatus, type SyncStatusView } from '@/domain/syncStatus'
import { readSyncSnapshot } from '@/data/sync/statusSource'
import {
  getSyncControllerSnapshot,
  requestRetryFailed,
  requestSyncNow,
  subscribeSyncController,
} from '@/data/sync/statusBus'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { useSessionValidity } from './sessionValidityContext'

// Frecuencia del texto relativo («hace 4 min»); no anuncia nada a lectores de pantalla.
export const SYNC_STATUS_TICK_MS = 30_000

const readOnline = (): boolean => {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false
  } catch {
    return true
  }
}

const isDocumentVisible = (): boolean => {
  try {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden'
  } catch {
    return true
  }
}

export interface SyncStatusState {
  view: SyncStatusView | null
  syncNow: () => void
  retryFailed: () => void
}

export const useSyncStatus = (): SyncStatusState => {
  const bridge = useSyncExternalStore(
    subscribeSyncController,
    getSyncControllerSnapshot,
    getSyncControllerSnapshot,
  )
  const validity = useSessionValidity()
  const activeWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)
  const [online, setOnline] = useState(readOnline)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Sin controlador activo (sin sesión/host) no se toca la base ni se escucha nada.
  const snapshot = useLiveQuery(
    () => (bridge.available ? readSyncSnapshot() : Promise.resolve(null)),
    [bridge.available],
  )

  useEffect(() => {
    if (!bridge.available) return
    const refresh = () => setOnline(readOnline())
    refresh()
    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    return () => {
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
    }
  }, [bridge.available])

  // «Hace N min» se actualiza solo mientras la app está visible; oculta, no corre.
  useEffect(() => {
    if (!bridge.available) return
    const refresh = () => setNowMs(Date.now())
    refresh()
    let interval: number | null = null
    const start = () => {
      if (interval !== null) return
      interval = window.setInterval(refresh, SYNC_STATUS_TICK_MS)
    }
    const stop = () => {
      if (interval === null) return
      window.clearInterval(interval)
      interval = null
    }
    const onVisibility = () => {
      if (isDocumentVisible()) {
        refresh()
        start()
      } else stop()
    }
    if (isDocumentVisible()) start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [bridge.available])

  const view = useMemo(() => {
    if (!bridge.available || !snapshot) return null
    return computeSyncStatus(snapshot, {
      nowMs,
      online,
      running: bridge.running,
      manualDeferred: bridge.manualDeferred,
      activeWorkout,
      sessionExpired: validity?.state === 'expired',
      accountsEnabled: accountsUiEnabled(),
    })
  }, [
    bridge.available,
    bridge.running,
    bridge.manualDeferred,
    snapshot,
    nowMs,
    online,
    activeWorkout,
    validity?.state,
  ])

  return { view, syncNow: requestSyncNow, retryFailed: requestRetryFailed }
}
