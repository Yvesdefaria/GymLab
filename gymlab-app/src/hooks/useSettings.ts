// Hooks de configuración de la app y de bloqueo de pantalla durante la sesión.
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { metaRepo } from '@/data/repositories/facades/meta'
import { track } from '@/lib/telemetry'
import {
  DEFAULT_SETTINGS,
  SETTINGS_META_KEY,
  type AppSettings,
} from '@/domain/settings'

// Serializa las escrituras de settings para que dos update concurrentes no se pisen el campo del otro.
let settingsWriteQueue: Promise<unknown> = Promise.resolve()

// Lee los ajustes persistidos fusionándolos con los valores por defecto y permite actualizarlos.
export const useSettings = () => {
  const stored = useLiveQuery(
    () => metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {}),
    []
  )

  const settings = useMemo<AppSettings>(
    () => ({ ...DEFAULT_SETTINGS, ...stored }),
    [stored]
  )

  // true cuando los ajustes persistidos ya están cargados (evita actuar sobre los defaults).
  const loaded = stored !== undefined

  const update = useCallback(async (patch: Partial<AppSettings>) => {
    track('settings_changed', { key: Object.keys(patch).join(',') })
    const write = settingsWriteQueue.then(async () => {
      const persisted = await metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {})
      const next = { ...DEFAULT_SETTINGS, ...persisted, ...patch }
      await metaRepo.setJson(SETTINGS_META_KEY, next)
    })
    settingsWriteQueue = write.catch(() => undefined)
    await write
  }, [])

  return { settings, update, loaded }
}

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
