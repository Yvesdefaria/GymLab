// F148.8: comprobación de sesión sin cargar Supabase, cierre de sesión local
// (web y Keystore nativo) y limpieza de la sesión de Supabase para el reset.
import { STORAGE_KEYS } from '@/contracts/storage'
import { isValidAccountId } from '@/domain/accountDb'
import { isNative } from '@/platform'
import { secureSessionStorage } from '@/platform/secureStorage'
import { waitAtMost } from '@/lib/waitAtMost'
import { withTimeout } from '@/lib/withTimeout'
import { readActiveAccountId } from './activeAccount'
import {
  isSupabaseSessionKey,
  listStorageKeys,
  localStorageOrNull,
} from './browserStorage'

export interface ResetSession {
  activeAccountId: string | null
  sessionActive: boolean
}

const SIGN_OUT_ATTEMPT_WAIT_MS = 4000
const SECURE_WAIT_MS = 3000

const parseUserId = (raw: string | null): string | null => {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as { user?: { id?: unknown } } | null
    const id = parsed?.user?.id
    return typeof id === 'string' && isValidAccountId(id) ? id.toLowerCase() : null
  } catch {
    return null
  }
}

const supabaseKeyFromEnv = (): string | null => {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL
    if (!url?.trim()) return null
    return `sb-${new URL(url.trim()).hostname.split('.')[0]}-auth-token`
  } catch {
    return null
  }
}

// Detecta la sesión persistida sin importar el SDK de Supabase: primero el id de
// cuenta activo y después la sesión web (`sb-…-auth-token`). En nativo solo toca el
// almacenamiento seguro si hay marcas de cuenta en el dispositivo.
export const readResetSession = async (
  storage = localStorageOrNull(),
): Promise<ResetSession> => {
  const active = readActiveAccountId(storage)
  if (active) return { activeAccountId: active, sessionActive: true }
  if (!storage) return { activeAccountId: null, sessionActive: false }
  const keys = listStorageKeys(storage)
  const sessionKey = keys.find((key) => isSupabaseSessionKey(key))
  if (sessionKey) {
    const userId = parseUserId(storage.getItem(sessionKey))
    return { activeAccountId: userId, sessionActive: true }
  }
  const hasAccountMarkers = keys.some(
    (key) =>
      key.startsWith(STORAGE_KEYS.deviceMetaCarriedPrefix) ||
      key.startsWith(STORAGE_KEYS.sessionValidatedPrefix),
  )
  if (isNative() && hasAccountMarkers) {
    const secure = secureSessionStorage()
    if (secure) {
      try {
        const secureKeys = typeof secure.keys === 'function' ? await withTimeout(secure.keys(), SECURE_WAIT_MS, 'secure-timeout') : []
        const secureSessionKey = secureKeys.find((key) => isSupabaseSessionKey(key))
        if (secureSessionKey) {
          const userId = parseUserId(await secure.getItem(secureSessionKey))
          return { activeAccountId: userId, sessionActive: true }
        }
      } catch {
        // Almacenamiento seguro ilegible: se trata como sin sesión visible.
      }
    }
  }
  return { activeAccountId: null, sessionActive: false }
}

// Borra la sesión de Supabase persistida: claves `sb-…-auth-token*` en web y en el
// almacenamiento seguro nativo (lista de claves + claves derivadas del entorno).
export const clearSupabaseSession = async (): Promise<void> => {
  const storage = localStorageOrNull()
  if (storage) {
    const keys = listStorageKeys(storage)
    for (const key of keys) {
      if (!isSupabaseSessionKey(key)) continue
      try {
        storage.removeItem(key)
      } catch {
        // Best-effort por clave en web.
      }
    }
  }
  if (!isNative()) return
  const secure = secureSessionStorage()
  if (!secure) return
  const derived = [
    supabaseKeyFromEnv(),
    supabaseKeyFromEnv() ? `${supabaseKeyFromEnv()}-user` : null,
    supabaseKeyFromEnv() ? `${supabaseKeyFromEnv()}-code-verifier` : null,
  ].filter((key): key is string => typeof key === 'string')
  const secureKeys =
    typeof secure.keys === 'function'
      ? await withTimeout(secure.keys(), SECURE_WAIT_MS, 'secure-timeout')
      : []
  const toRemove = new Set([
    ...secureKeys.filter((key) => isSupabaseSessionKey(key)),
    ...derived,
  ])
  for (const key of toRemove) await withTimeout(secure.removeItem(key), SECURE_WAIT_MS, 'secure-timeout')
}

// Intenta cerrar sesión en el proveedor sin bloquear si no hay red; pase lo que pase
// limpia la sesión local y el id de cuenta activa.
export const signOutAndClearSession = async (): Promise<void> => {
  const session = await readResetSession()
  if (session.sessionActive) {
    try {
      const { authRepo } = await import('@/data/repositories/authRepo')
      const attempt = authRepo.signOut().catch(() => undefined)
      await waitAtMost(attempt, SIGN_OUT_ATTEMPT_WAIT_MS)
    } catch {
      // Sin sesión remota o sin configuración: la sesión local se borra igual.
    }
  }
  await clearSupabaseSession()
  try {
    localStorageOrNull()?.removeItem(STORAGE_KEYS.activeAccountId)
  } catch {
    // Best-effort: el barrido de claves del reset vuelve a intentarlo.
  }
}
