// F148.8: completa en el arranque siguiente un reset cortado a mitad de borrado.
// Corre antes de abrir ninguna base (ver app/seeding) para que nunca se muestre una
// cuenta a medio borrar. Módulo autocontenido a propósito: no importa el esquema
// Dexie ni los módulos de cuentas del reset para no abrir ni migrar bases al pasar.
import {
  RESET_FULL_MARKER,
  RESET_IN_PROGRESS_STORAGE_KEY,
  RESET_LOCAL_STORAGE_KEYS,
  RESET_SESSION_STORAGE_KEYS,
  STORAGE_KEYS,
} from '@/contracts/storage'
import { isNative } from '@/platform'
import { secureSessionStorage } from '@/platform/secureStorage'
import { withTimeout } from '@/lib/withTimeout'
import {
  clearResetJournal,
  isStorageSealed,
  newResetId,
  readResetJournal,
  sealStorage,
  writeResetJournal,
} from './resetJournal'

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
      const infos = await withTimeout(idb.databases(), OPEN_TIMEOUT_MS, 'list-timeout')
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
      // Respondió tarde: la app ya puede estar usando esta base; vaciarla borraría lo nuevo.
      if (settled) {
        database.close()
        return
      }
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
  const secureKeys = await withTimeout(secure.keys(), OPEN_TIMEOUT_MS, 'secure-timeout')
  for (const key of secureKeys) {
    if (SUPABASE_KEY_RE.test(key)) await withTimeout(secure.removeItem(key), OPEN_TIMEOUT_MS, 'secure-timeout')
  }
}

// Sesión segura que no se pudo quitar: se reintenta igual que una base.
const PENDING_SESSION = '@session'

const readMarker = (): string | null => {
  try {
    return local()?.getItem(RESET_IN_PROGRESS_STORAGE_KEY) ?? null
  } catch {
    return null
  }
}

const isPendingName = (name: unknown): name is string =>
  typeof name === 'string' && (name === PENDING_SESSION || isOwnDbName(name))

const parsePending = (marker: string): string[] => {
  try {
    const parsed: unknown = JSON.parse(marker)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isPendingName)
  } catch {
    return []
  }
}

const activeAccountId = (): string | null => {
  try {
    const id = local()?.getItem(STORAGE_KEYS.activeAccountId)
    return typeof id === 'string' && UUID_RE.test(id) ? id.toLowerCase() : null
  } catch {
    return null
  }
}

// Ante la duda se pierde la marca, no los datos: dejar una marca que no refleja lo
// pendiente repetiría el borrado sobre lo que el usuario cree después.
const writePending = (names: readonly string[]): void => {
  const storage = local()
  try {
    if (names.length > 0) {
      storage?.setItem(RESET_IN_PROGRESS_STORAGE_KEY, JSON.stringify(names))
      return
    }
  } catch {
    // Sin espacio: se quita abajo.
  }
  try {
    storage?.removeItem(RESET_IN_PROGRESS_STORAGE_KEY)
  } catch {
    // Storage bloqueado.
  }
}

// Vacía y borra. Vaciada ya no guarda nada, aunque otra pestaña impida borrar el archivo;
// si no abre, borrarla entera también sirve. Solo queda pendiente si fallan las dos.
const wipeDatabase = async (name: string): Promise<boolean> => {
  let cleared = false
  try {
    await clearExistingStores(name)
    cleared = true
  } catch (error) {
    console.error('No se pudo vaciar una base local del reset interrumpido', error)
  }
  try {
    await deleteDatabase(name)
    return true
  } catch (error) {
    if (!cleared) console.error('No se pudo borrar una base local del reset interrumpido', error)
    return cleared
  }
}

export interface ResetRecoveryResult {
  // Los stores ya leyeron las claves viejas de localStorage: hay que recargar.
  reload: boolean
}

const wipePending = async (targets: readonly string[], full: boolean): Promise<string[]> => {
  const failed: string[] = []
  for (const name of targets) {
    if (name === PENDING_SESSION) continue
    if (!(await wipeDatabase(name))) failed.push(name)
  }
  // En un reintento, con cuenta activa la sesión guardada es de un ingreso posterior.
  if (targets.includes(PENDING_SESSION) && (full || activeAccountId() === null)) {
    try {
      await clearSupabaseLocal()
    } catch (error) {
      failed.push(PENDING_SESSION)
      console.error('No se pudo limpiar la sesión local del reset interrumpido', error)
    }
  }
  return failed
}

const clearAllKeys = (): void => {
  clearStoredKeys(local(), [...RESET_LOCAL_STORAGE_KEYS, ...ACCOUNT_KEYS])
  clearStoredKeys(session(), RESET_SESSION_STORAGE_KEYS)
}

const withoutNextDb = (names: readonly string[]): string[] => {
  const active = activeAccountId()
  const nextDb = active === null ? 'GymLabDB' : `GymLabDB__${active}`
  return names.filter((name) => name.toLowerCase() !== nextDb.toLowerCase())
}

// Completa un reset cortado antes de abrir ninguna base. La primera vez borra todo; lo
// que no se pudo queda anotado por nombre y es lo único que se reintenta después. La
// base que la app abrirá a continuación nunca queda anotada: desde este arranque puede
// tener datos nuevos.
export const completeInterruptedReset = async (): Promise<ResetRecoveryResult> => {
  const journal = await readResetJournal()
  const marker = readMarker()
  if (journal === null && marker === null) return { reload: false }

  if (journal?.phase === 'wiping' || marker === RESET_FULL_MARKER) {
    const failed = await wipePending([...(await listOwnNames()), PENDING_SESSION], true)
    clearAllKeys()
    const names = withoutNextDb(failed)
    writePending(names)
    const id = newResetId()
    sealStorage(id)
    try {
      await writeResetJournal({ id, phase: 'settling', names })
    } catch {
      // Una marca que siguiera en `wiping` repetiría el borrado sobre datos nuevos.
      await clearResetJournal().catch(() => undefined)
      return { reload: false }
    }
    return { reload: true }
  }

  // Terminó, pero la app se cerró antes de que localStorage llegara a disco: solo claves.
  const stale = journal?.phase === 'settling' && !isStorageSealed(journal)
  if (journal && stale) {
    clearAllKeys()
    await clearSupabaseLocal().catch(() => undefined)
    sealStorage(journal.id)
  }
  const pending = journal ? journal.names.filter(isPendingName) : parsePending(marker ?? '')
  const names = withoutNextDb(await wipePending(pending, false))
  writePending(names)
  if (journal) {
    if (names.length === 0 && journal.phase === 'pending') await clearResetJournal()
    else await writeResetJournal({ ...journal, names })
  }
  // Si el sello no queda guardado, recargar daría vueltas: se sigue sin recargar.
  return { reload: journal !== null && stale && isStorageSealed(journal) }
}
