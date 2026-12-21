// Store compartido de ajustes: una sola live query sobre meta.settings y escrituras
// serializadas con merge contra el último valor persistido (07c H3, Fase 160 T4).
import { createContext } from 'react'
import { liveQuery, type Subscription } from 'dexie'
import { metaRepo } from '@/data/repositories/facades/meta'
import { track } from '@/lib/telemetry'
import {
  DEFAULT_SETTINGS,
  SETTINGS_META_KEY,
  type AppSettings,
} from '@/domain/settings'

export type SettingsSnapshot = {
  settings: AppSettings
  loaded: boolean
}

export type SettingsStore = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => SettingsSnapshot
}

// Serializa las escrituras de settings para que dos update concurrentes no se pisen el campo del otro.
let settingsWriteQueue: Promise<unknown> = Promise.resolve()

// Persiste un patch haciendo merge contra lo último guardado (no contra el snapshot del render).
export const updateSettings = async (patch: Partial<AppSettings>) => {
  track('settings_changed', { key: Object.keys(patch).join(',') })
  const write = settingsWriteQueue.then(async () => {
    const persisted = await metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {})
    const next = { ...DEFAULT_SETTINGS, ...persisted, ...patch }
    await metaRepo.setJson(SETTINGS_META_KEY, next)
  })
  settingsWriteQueue = write.catch(() => undefined)
  await write
}

// Compara valores ya serializados (arrays/objetos planos) para reutilizar referencias
// estables: un campo ajeno no debe re-renderizar a useSetting(key).
const settingsValueEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => settingsValueEqual(value, b[index]))
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const aRecord = a as Record<string, unknown>
    const bRecord = b as Record<string, unknown>
    const aKeys = Object.keys(aRecord)
    const bKeys = Object.keys(bRecord)
    return (
      aKeys.length === bKeys.length &&
      aKeys.every((key) => settingsValueEqual(aRecord[key], bRecord[key]))
    )
  }
  return false
}

const mergeStoredSettings = (previous: AppSettings, stored: Partial<AppSettings>): AppSettings => {
  const next = { ...DEFAULT_SETTINGS, ...stored }
  for (const key of Object.keys(next) as Array<keyof AppSettings>) {
    if (settingsValueEqual(previous[key], next[key])) {
      next[key] = previous[key] as never
    }
  }
  return next
}

// Crea el store de settings. La live query se abre con el primer suscriptor y se
// comparte entre todos los consumidores del provider (o del fallback aislado).
export const createSettingsStore = (): SettingsStore => {
  let snapshot: SettingsSnapshot = { settings: DEFAULT_SETTINGS, loaded: false }
  let subscription: Subscription | null = null
  const listeners = new Set<() => void>()

  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    if (!subscription) {
      subscription = liveQuery(() =>
        metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {})
      ).subscribe({
        next: (stored) => {
          snapshot = {
            settings: mergeStoredSettings(snapshot.settings, stored),
            loaded: true,
          }
          for (const current of listeners) current()
        },
      })
    }
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0 && subscription) {
        subscription.unsubscribe()
        subscription = null
      }
    }
  }

  return {
    subscribe,
    getSnapshot: () => snapshot,
  }
}

export const SettingsStoreContext = createContext<SettingsStore | null>(null)
