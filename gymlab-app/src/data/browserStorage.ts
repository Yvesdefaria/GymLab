// Acceso seguro a localStorage/sessionStorage y enumeración de claves (F148.8).
// Leer la propiedad global o una clave puede lanzar SecurityError si el
// almacenamiento está bloqueado: se trata como «sin storage», nunca rompe.
export interface SafeStorage extends Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  key?: (index: number) => string | null
  length?: number
}

const readGlobal = (kind: 'local' | 'session'): Storage | undefined => {
  try {
    if (typeof window !== 'undefined') {
      const candidate = kind === 'local' ? window.localStorage : window.sessionStorage
      if (candidate) return candidate
    }
  } catch {
    // WebView/origen con almacenamiento bloqueado: sigue la búsqueda global.
  }
  try {
    const candidate = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage
    return typeof candidate === 'undefined' ? undefined : candidate
  } catch {
    return undefined
  }
}

export const localStorageOrNull = (): SafeStorage | undefined => readGlobal('local')

export const sessionStorageOrNull = (): SafeStorage | undefined => readGlobal('session')

// Lista las claves propias del storage; si el entorno no expone length/key (dobles de
// tests viejos) devuelve lo que se pueda enumerar, sin lanzar.
export const listStorageKeys = (storage: SafeStorage | undefined): string[] => {
  if (!storage) return []
  try {
    const keys: string[] = []
    const length = typeof storage.length === 'number' ? storage.length : 0
    const keyAt = storage.key
    if (typeof keyAt !== 'function') return keys
    for (let i = 0; i < length; i += 1) {
      const key = keyAt.call(storage, i)
      if (typeof key === 'string') keys.push(key)
    }
    return keys
  } catch {
    return []
  }
}

// La sesión de Supabase vive en `sb-<ref>-auth-token` (y sufijos -user, -code-verifier…).
export const isSupabaseSessionKey = (key: string): boolean => /^sb-.+-auth-token/.test(key)

export const readLocalStorage = (key: string): string | null => {
  try {
    return localStorageOrNull()?.getItem(key) ?? null
  } catch {
    return null
  }
}
