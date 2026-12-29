// F148.8: borrado de las bases IndexedDB propias de GymLab (anónima, de cuentas y
// copias). Las bases de cuenta se vacían por tablas antes de intentar borrarlas, así
// una pestaña que mantiene la conexión abierta no deja el reset colgado ni datos
// visibles. Nunca toca bases ajenas a GymLab.
import { isGymLabBackupDbName, listGymLabDatabaseNames } from '@/data/accountDbInspection'

export interface WipeDatabasesOptions {
  activeDbName?: string | null
  includeActive?: boolean
  deleteTimeoutMs?: number
}

const DEFAULT_DELETE_TIMEOUT_MS = 3000
const OPEN_TIMEOUT_MS = 3000

const withTimeout = <T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    task,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(label)), timeoutMs)
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer)
  })
}

const deleteDatabase = (name: string, timeoutMs: number): Promise<void> =>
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
    timer = setTimeout(() => finish(() => reject(new Error('delete-timeout'))), timeoutMs)
    request.onsuccess = () => finish(resolve)
    request.onerror = () =>
      finish(() => reject(request.error ?? new Error('delete-error')))
    request.onblocked = () => finish(() => reject(new Error('delete-blocked')))
  })

const openExistingRaw = (name: string): Promise<IDBDatabase | null> =>
  new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB
    if (!idb) {
      resolve(null)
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
    request.onsuccess = () => {
      const database = request.result
      // Respondió tarde: nadie la espera ya y una conexión abierta bloquearía el borrado.
      if (settled) database.close()
      else finish(() => resolve(database))
    }
    request.onerror = () => {
      finish(() => {
        if (upgradeAttempted) resolve(null)
        else reject(request.error ?? new Error('open-error'))
      })
    }
    request.onblocked = () => finish(() => reject(new Error('open-blocked')))
  })

const clearAllStores = async (name: string): Promise<void> => {
  const database = await openExistingRaw(name)
  if (!database) return
  try {
    const storeNames = Array.from(database.objectStoreNames)
    if (storeNames.length === 0) return
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(storeNames, 'readwrite')
        for (const store of storeNames) transaction.objectStore(store).clear()
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error ?? new Error('clear-error'))
        transaction.onabort = () => reject(transaction.error ?? new Error('clear-abort'))
      }),
      OPEN_TIMEOUT_MS,
      'clear-timeout',
    )
  } finally {
    try {
      database.close()
    } catch {
      // Conexión ya cerrada.
    }
  }
}

const wipeGymLabDatabase = async (name: string, timeoutMs: number): Promise<void> => {
  // Primero se vacían las tablas: si otra pestaña bloquea el deleteDatabase, los datos
  // ya no quedan visibles ni recuperables por la app.
  let clearError: unknown
  try {
    await clearAllStores(name)
  } catch (error) {
    clearError = error ?? new Error('clear-error')
  }
  try {
    await deleteDatabase(name, timeoutMs)
  } catch {
    // Con las tablas vacías basta: el delete se resolverá cuando cierre la otra pestaña.
    if (clearError !== undefined) throw clearError
  }
}

export const wipeGymLabDatabases = async (options: WipeDatabasesOptions = {}): Promise<void> => {
  const timeoutMs = options.deleteTimeoutMs ?? DEFAULT_DELETE_TIMEOUT_MS
  const { names } = await listGymLabDatabaseNames()
  const targets = new Set(names)
  const active = options.activeDbName ?? null
  if (active) {
    if (options.includeActive) targets.add(active)
    else targets.delete(active)
  }
  // Una base dañada no frena al resto; el fallo se informa al final.
  let failure: unknown
  for (const name of [...targets]) {
    try {
      // Una copia se borra sin abrirla; si otra pestaña lo impide, el arranque la completa.
      if (isGymLabBackupDbName(name)) await deleteDatabase(name, timeoutMs)
      else await wipeGymLabDatabase(name, timeoutMs)
    } catch (error) {
      failure ??= error
    }
  }
  if (failure !== undefined) throw failure
}
