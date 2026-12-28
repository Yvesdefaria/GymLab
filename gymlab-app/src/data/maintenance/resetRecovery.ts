// F148.8: completa en el arranque siguiente un reset cortado a mitad de borrado.
// Corre antes de abrir ninguna base (ver app/seeding) para que nunca se muestre una
// cuenta a medio borrar. Módulo autocontenido a propósito: no importa el esquema
// Dexie ni los módulos de cuentas del reset para no abrir ni migrar bases al pasar.
import {
  RESET_IN_PROGRESS_STORAGE_KEY,
  RESET_LOCAL_STORAGE_KEYS,
  RESET_SESSION_STORAGE_KEYS,
  STORAGE_KEYS,
} from '@/contracts/storage'
import { isNative } from '@/platform'
import { secureSessionStorage } from '@/platform/secureStorage'

type SafeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & {
  key?: (index: number) => string | null
  length?: number
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DELETE_TIMEOUT_MS = 3000
const OPEN_TIMEOUT_MS = 3000
const SUPABASE_KEY_RE = /^sb-.+-auth-token/

const local = (): SafeStorage | undefined => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  } catch {
    // Storage bloqueado.
  }
  try {
    return typeof globalThis.localStorage === 'undefined' ? undefined : globalThis.localStorage
  } catch {
    return undefined
  }
}

const session = (): SafeStorage | undefined => {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage
  } catch {
    // Storage bloqueado.
  }
  try {
    return typeof globalThis.sessionStorage === 'undefined' ? undefined : globalThis.sessionStorage
  } catch {
    return undefined
  }
}

const keysOf = (storage: SafeStorage | undefined): string[] => {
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

const isOwnDbName = (name: string): boolean => {
  if (name === 'GymLabDB' || name === 'GymLabBackup') return true
  for (const prefix of ['GymLabDB__', 'GymLabBackup__']) {
    if (name.startsWith(prefix) && UUID_RE.test(name.slice(prefix.length))) return true
  }
  return false
}

const knownAccountIds = (storage: SafeStorage | undefined): string[] => {
  const ids = new Set<string>()
  if (!storage) return []
  try {
    const active = storage.getItem(STORAGE_KEYS.activeAccountId)
    if (typeof active === 'string' && UUID_RE.test(active)) ids.add(active.toLowerCase())
  } catch {
    // Storage bloqueado.
  }
  for (const key of keysOf(storage)) {
    for (const prefix of [STORAGE_KEYS.deviceMetaCarriedPrefix, STORAGE_KEYS.sessionValidatedPrefix]) {
      if (!key.startsWith(prefix)) continue
      const suffix = key.slice(prefix.length).toLowerCase()
      if (UUID_RE.test(suffix)) ids.add(suffix)
    }
    if (!SUPABASE_KEY_RE.test(key)) continue
    try {
      const raw = storage.getItem(key)
      const parsed = raw ? (JSON.parse(raw) as { user?: { id?: unknown } }) : null
      const id = parsed?.user?.id
      if (typeof id === 'string' && UUID_RE.test(id)) ids.add(id.toLowerCase())
    } catch {
      // Sesión no JSON: no aporta id.
    }
  }
  return [...ids]
}

const listOwnNames = async (): Promise<string[]> => {
  const idb = globalThis.indexedDB as
    | (IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> })
    | undefined
  if (idb && typeof idb.databases === 'function') {
    try {
      const infos = await idb.databases()
      const names = infos
        .map((info) => info.name)
        .filter((name): name is string => typeof name === 'string' && isOwnDbName(name))
      return [...new Set(names)]
    } catch {
      // Sin enumeración: se usan las cuentas conocidas.
    }
  }
  const names = new Set<string>(['GymLabDB', 'GymLabBackup'])
  for (const id of knownAccountIds(local())) {
    names.add(`GymLabDB__${id}`)
    names.add(`GymLabBackup__${id}`)
  }
  return [...names]
}

const deleteDatabase = (name: string): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const idb = globalThis.indexedDB
    if (!idb) {
      resolve()
      return
    }
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      fn()
    }
    let request: IDBOpenDBRequest
    try {
      request = idb.deleteDatabase(name)
    } catch (error) {
      reject(error)
      return
    }
    timer = setTimeout(() => finish(() => reject(new Error('delete-timeout'))), DELETE_TIMEOUT_MS)
    request.onsuccess = () => finish(resolve)
    request.onerror = () => finish(() => reject(request.error ?? new Error('delete-error')))
    request.onblocked = () => finish(() => reject(new Error('delete-blocked')))
  })

const clearExistingStores = (name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB
    if (!idb) {
      resolve()
      return
    }
    let settled = false
    let upgradeAttempted = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      fn()
    }
    let request: IDBOpenDBRequest
    try {
      request = idb.open(name)
    } catch (error) {
      reject(error)
      return
    }
    timer = setTimeout(() => finish(() => reject(new Error('open-timeout'))), OPEN_TIMEOUT_MS)
    request.onupgradeneeded = () => {
      upgradeAttempted = true
      try {
        request.transaction?.abort()
      } catch {
        // Transacción ya cerrada.
      }
    }
    request.onerror = () => {
      finish(() => {
        if (upgradeAttempted) resolve()
        else reject(request.error ?? new Error('open-error'))
      })
    }
    request.onblocked = () => finish(() => reject(new Error('open-blocked')))
    request.onsuccess = () => {
      const database = request.result
      const storeNames = Array.from(database.objectStoreNames)
      if (storeNames.length === 0) {
        database.close()
        finish(resolve)
        return
      }
      let transaction: IDBTransaction
      try {
        transaction = database.transaction(storeNames, 'readwrite')
        for (const store of storeNames) transaction.objectStore(store).clear()
      } catch (error) {
        database.close()
        finish(() => reject(error))
        return
      }
      transaction.oncomplete = () => {
        database.close()
        finish(resolve)
      }
      transaction.onerror = () => {
        database.close()
        finish(() => reject(transaction.error ?? new Error('clear-error')))
      }
      transaction.onabort = () => {
        database.close()
        finish(() => reject(transaction.error ?? new Error('clear-abort')))
      }
    }
  })

const clearStoredKeys = (storage: SafeStorage | undefined, keys: readonly string[]): void => {
  if (!storage) return
  const all = keysOf(storage)
  for (const key of keys) {
    const targets = key.endsWith('.')
      ? [key, ...all.filter((candidate) => candidate.startsWith(key))]
      : [key]
    for (const target of targets) {
      try {
        storage.removeItem(target)
      } catch {
        // Best-effort por clave.
      }
    }
  }
}

const ACCOUNT_KEYS: readonly string[] = [
  STORAGE_KEYS.activeAccountId,
  STORAGE_KEYS.deviceMetaCarriedPrefix,
  STORAGE_KEYS.sessionValidatedPrefix,
]

const clearSupabaseLocal = async (): Promise<void> => {
  const storage = local()
  for (const key of keysOf(storage)) {
    if (!SUPABASE_KEY_RE.test(key)) continue
    try {
      storage?.removeItem(key)
    } catch {
      // Best-effort en web.
    }
  }
  if (!isNative()) return
  const secure = secureSessionStorage()
  if (!secure) return
  const secureKeys = await secure.keys()
  for (const key of secureKeys) {
    if (SUPABASE_KEY_RE.test(key)) await secure.removeItem(key)
  }
}

// Completa el wipe y limpia las claves; el marcador se quita último y solo si el
// borrado de bases terminó bien (si no, el próximo arranque lo reintenta).
export const completeInterruptedReset = async (): Promise<void> => {
  let wiped = true
  for (const name of await listOwnNames()) {
    const backup = name === 'GymLabBackup' || name.startsWith('GymLabBackup__')
    if (!backup) {
      try {
        await clearExistingStores(name)
      } catch (error) {
        wiped = false
        console.error('No se pudo vaciar una base local del reset interrumpido', error)
      }
    }
    try {
      await deleteDatabase(name)
    } catch (error) {
      wiped = false
      console.error('No se pudo borrar una base local del reset interrumpido', error)
    }
  }
  try {
    await clearSupabaseLocal()
  } catch (error) {
    wiped = false
    console.error('No se pudo limpiar la sesión local del reset interrumpido', error)
  }
  clearStoredKeys(local(), [...RESET_LOCAL_STORAGE_KEYS, ...ACCOUNT_KEYS])
  clearStoredKeys(session(), RESET_SESSION_STORAGE_KEYS)
  if (wiped) {
    try {
      local()?.removeItem(RESET_IN_PROGRESS_STORAGE_KEY)
    } catch {
      // Storage bloqueado: el marcador queda para el próximo arranque.
    }
  }
}
