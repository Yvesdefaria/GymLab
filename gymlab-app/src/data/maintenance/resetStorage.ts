// F148.8: marcador de wipe interrumpido y limpieza de claves del reset. Módulo
// liviano (sin Dexie ni Supabase) para poder usarlo tanto en el reset como en el
// arranque que completa un wipe cortado.
import {
  RESET_FULL_MARKER,
  RESET_IN_PROGRESS_STORAGE_KEY,
  RESET_LOCAL_STORAGE_KEYS,
  RESET_SESSION_STORAGE_KEYS,
  STORAGE_KEYS,
} from '@/contracts/storage'
import { isGymLabDbName } from '@/data/accountDbInspection'
import {
  listStorageKeys,
  localStorageOrNull,
  sessionStorageOrNull,
  type SafeStorage,
} from '@/data/browserStorage'

type WritableStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const markerKey = (): string => RESET_IN_PROGRESS_STORAGE_KEY

// F148.8: claves de cuenta y marcas por cuenta que el reset borra además del barrido
// histórico; los prefijos se expanden contra las claves reales del storage.
const ACCOUNT_RESET_KEYS: readonly string[] = [
  STORAGE_KEYS.activeAccountId,
  STORAGE_KEYS.deviceMetaCarriedPrefix,
  STORAGE_KEYS.sessionValidatedPrefix,
]

export const readResetInProgress = (storage: WritableStorage | undefined = localStorageOrNull()): boolean => {
  try {
    return storage?.getItem(markerKey()) != null
  } catch {
    return false
  }
}

// Bases que un reset anterior no pudo borrar; el arranque las reintenta por nombre.
export const pendingResetNames = (storage: WritableStorage | undefined = localStorageOrNull()): string[] => {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(markerKey()) ?? 'null')
    if (!Array.isArray(parsed)) return []
    return parsed.filter((name): name is string => typeof name === 'string' && isGymLabDbName(name))
  } catch {
    return []
  }
}

// Algo de un reset anterior sigue sin poder borrarse (una base o la sesión segura).
export const hasPendingReset = (storage: WritableStorage | undefined = localStorageOrNull()): boolean => {
  try {
    const marker = storage?.getItem(markerKey()) ?? null
    return marker !== null && marker !== RESET_FULL_MARKER
  } catch {
    return false
  }
}

// Se escribe antes del primer borrado: si falla, el reset no empieza a borrar.
export const markResetInProgress = (storage: WritableStorage | undefined = localStorageOrNull()): void => {
  if (!storage) throw new Error('No se pudo marcar el reset en curso')
  storage.setItem(markerKey(), RESET_FULL_MARKER)
}

// Se limpia último, cuando ya no queda nada por borrar.
export const clearResetInProgress = (storage: WritableStorage | undefined = localStorageOrNull()): void => {
  try {
    storage?.removeItem(markerKey())
  } catch {
    // Storage bloqueado: no hay forma de limpiar la marca; el próximo arranque la reintenta.
  }
}

const removeKeys = (
  storage: SafeStorage | undefined,
  keys: readonly string[],
): void => {
  if (!storage) return
  const allKeys = listStorageKeys(storage)
  for (const key of keys) {
    const matching = key.endsWith('.')
      ? [key, ...allKeys.filter((candidate) => candidate.startsWith(key))]
      : [key]
    for (const candidate of matching) {
      try {
        storage.removeItem(candidate)
      } catch {
        // Best-effort por clave: una clave bloqueada no frena el resto.
      }
    }
  }
}

export const clearResetStorage = (): void => {
  removeKeys(localStorageOrNull(), [...RESET_LOCAL_STORAGE_KEYS, ...ACCOUNT_RESET_KEYS])
  removeKeys(sessionStorageOrNull(), RESET_SESSION_STORAGE_KEYS)
}
