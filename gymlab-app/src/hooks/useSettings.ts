// Hooks de configuración de la app y de bloqueo de pantalla durante la sesión.
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  SettingsStoreContext,
  createSettingsStore,
  updateSettings,
  type SettingsStore,
} from './settingsStore'
import type { AppSettings } from '@/domain/settings'

// Usa el store del provider; sin provider cada consumidor mantiene su propio store
// (mismo comportamiento aislado que antes para tests y renders sueltos).
const useSettingsStore = (): SettingsStore => {
  const contextStore = useContext(SettingsStoreContext)
  const [fallbackStore] = useState(() => createSettingsStore())
  return contextStore ?? fallbackStore
}

// Fachada de compatibilidad: misma firma { settings, update, loaded } que antes.
export const useSettings = () => {
  const store = useSettingsStore()
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { settings: snapshot.settings, update: updateSettings, loaded: snapshot.loaded }
}

// Selector por campo: re-renderiza solo cuando cambia el valor de `key`.
export const useSetting = <K extends keyof AppSettings>(key: K): AppSettings[K] => {
  const store = useSettingsStore()
  return useSyncExternalStore(store.subscribe, () => store.getSnapshot().settings[key])
}

// Acción estable para actualizar ajustes sin suscribirse a todo el objeto.
export const useUpdateSettings = () => updateSettings

// Mantiene la pantalla despierta mientras `enabled` sea true (p. ej. durante un entrenamiento).
export const useWakeLock = (enabled: boolean) => {
  const sentinel = useRef<WakeLockSentinel | null>(null)

  useEffect(() => {
    let cancelled = false
    // Libera el bloqueo de pantalla si estaba activo.
    const release = async () => {
      try {
        await sentinel.current?.release()
      } catch {
        /* ignore */
      }
      sentinel.current = null
    }
    const acquire = async () => {
      if (!('wakeLock' in navigator)) return
      try {
        sentinel.current = await navigator.wakeLock.request('screen')
        sentinel.current.addEventListener('release', () => {
          if (!cancelled) sentinel.current = null
        })
      } catch {
        /* ignore */
      }
    }
    if (enabled) void acquire()
    else void release()
    const onVisibility = () => {
      if (enabled && document.visibilityState === 'visible') void acquire()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      void release()
    }
  }, [enabled])
}
