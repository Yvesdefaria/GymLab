// F148.8: lectura solo lectura del estado pendiente de las bases de cuenta y
// enumeración de bases propias de GymLab. Nunca abre una base con el esquema Dexie
// de la app (no migra): `indexedDB.open(name)` sin versión sobre la base instalada,
// y aborta el upgrade si no existía (no crea bases nuevas).
import { STORAGE_KEYS } from '@/contracts/storage'
import {
  ANON_BACKUP_DB_NAME,
  ANON_DB_NAME,
  backupDbNameFor,
  dbNameFor,
  isAccountDbName,
  isValidAccountId,
} from '@/domain/accountDb'
import { listStorageKeys, localStorageOrNull } from './browserStorage'
import { readActiveAccountId } from './activeAccount'

export const isAccountBackupDbName = (name: string | null | undefined): boolean => {
  const prefix = `${ANON_BACKUP_DB_NAME}__`
  return (
    typeof name === 'string' &&
    name.startsWith(prefix) &&
    isValidAccountId(name.slice(prefix.length))
  )
}

// Bases propias de GymLab: nunca bases ajenas al producto.
export const isGymLabBackupDbName = (name: string | null | undefined): boolean =>
  name === ANON_BACKUP_DB_NAME || isAccountBackupDbName(name)

export const isGymLabDbName = (name: string | null | undefined): boolean =>
  name === ANON_DB_NAME || isAccountDbName(name) || isGymLabBackupDbName(name)

const INSPECT_TIMEOUT_MS = 2000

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

const openExistingRaw = (name: string, timeoutMs = INSPECT_TIMEOUT_MS): Promise<IDBDatabase | null> => {
  return new Promise((resolve, reject) => {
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
    timer = setTimeout(() => {
      finish(() => reject(new Error('inspect-timeout')))
    }, timeoutMs)
    request.onupgradeneeded = () => {
      upgradeAttempted = true
      try {
        request.transaction?.abort()
      } catch {
        // La transacción ya se cerró: el error del request define el resultado.
      }
    }
    request.onsuccess = () => {
      const database = request.result
      finish(() => resolve(database))
    }
    request.onerror = () => {
      finish(() => {
        if (upgradeAttempted) resolve(null)
        else reject(request.error ?? new Error('inspect-error'))
      })
    }
    request.onblocked = () => {
      finish(() => reject(new Error('inspect-blocked')))
    }
  })
}

const readAll = <T>(database: IDBDatabase, store: string): Promise<T[]> =>
  new Promise((resolve, reject) => {
    const transaction = database.transaction(store, 'readonly')
    const request = transaction.objectStore(store).getAll()
    request.onsuccess = () => resolve(request.result as T[])
    request.onerror = () => reject(request.error ?? new Error('inspect-read-error'))
    transaction.onerror = () => reject(transaction.error ?? new Error('inspect-tx-error'))
  })

const readCount = (database: IDBDatabase, store: string): Promise<number> =>
  new Promise((resolve, reject) => {
    const transaction = database.transaction(store, 'readonly')
    const request = transaction.objectStore(store).count()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('inspect-count-error'))
    transaction.onerror = () => reject(transaction.error ?? new Error('inspect-tx-error'))
  })

const hasConfirmedSyncState = (rows: Record<string, unknown>[]): boolean =>
  rows.some((row) => {
    if (typeof row.lastSyncAt === 'string' && row.lastSyncAt.trim() !== '') return true
    if (typeof row.value === 'string') {
      try {
        const parsed = JSON.parse(row.value) as { lastSyncAt?: unknown } | null
        return typeof parsed?.lastSyncAt === 'string' && parsed.lastSyncAt.trim() !== ''
      } catch {
        return false
      }
    }
    return false
  })

const isPushedTombstone = (row: Record<string, unknown>): boolean =>
  typeof row.pushedAt === 'string' && row.pushedAt.trim() !== ''

// true = hay datos sin subir o el estado es ilegible (ante la duda, sin subir).
export const inspectAccountDbPending = async (name: string): Promise<boolean> => {
  let database: IDBDatabase | null = null
  try {
    database = await withTimeout(openExistingRaw(name), INSPECT_TIMEOUT_MS, 'inspect-timeout')
    if (!database) return false
    const stores = new Set(Array.from(database.objectStoreNames))
    const hasOutbox = stores.has('syncOutbox')
    const hasTombstones = stores.has('syncTombstones')
    const hasState = stores.has('syncState')
    if (!hasOutbox && !hasTombstones && !hasState) return true
    if (hasOutbox && (await readCount(database, 'syncOutbox')) > 0) return true
    if (hasTombstones) {
      const stones = (await readAll<Record<string, unknown>>(database, 'syncTombstones'))
      if (stones.some((row) => !isPushedTombstone(row))) return true
    }
    if (!hasState) return true
    const state = await readAll<Record<string, unknown>>(database, 'syncState')
    return !hasConfirmedSyncState(state)
  } catch {
    return true
  } finally {
    try {
      database?.close()
    } catch {
      // Sin conexión abierta que cerrar.
    }
  }
}

export const listKnownAccountIds = (storage = localStorageOrNull()): string[] => {
  const ids = new Set<string>()
  if (!storage) return []
  const active = readActiveAccountId(storage)
  if (active) ids.add(active)
  const keys = listStorageKeys(storage)
  for (const key of keys) {
    for (const prefix of [STORAGE_KEYS.deviceMetaCarriedPrefix, STORAGE_KEYS.sessionValidatedPrefix]) {
      if (!key.startsWith(prefix)) continue
      const suffix = key.slice(prefix.length).toLowerCase()
      if (isValidAccountId(suffix)) ids.add(suffix)
    }
    if (/^sb-.+-auth-token/.test(key)) {
      try {
        const raw = storage.getItem(key)
        if (raw) {
          const parsed = JSON.parse(raw) as { user?: { id?: unknown } } | null
          const userId = parsed?.user?.id
          if (typeof userId === 'string' && isValidAccountId(userId)) ids.add(userId.toLowerCase())
        }
      } catch {
        // Valor de sesión no JSON: no aporta un id conocido.
      }
    }
  }
  return [...ids]
}

export interface GymLabDatabaseList {
  names: string[]
  enumerated: boolean
}

export const listGymLabDatabaseNames = async (): Promise<GymLabDatabaseList> => {
  const idb = globalThis.indexedDB as
    | (IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> })
    | undefined
  if (idb && typeof idb.databases === 'function') {
    try {
      const infos = await idb.databases()
      const names = infos
        .map((info) => info.name)
        .filter((name): name is string => typeof name === 'string' && isGymLabDbName(name))
      return { names: [...new Set(names)], enumerated: true }
    } catch {
      // Sin enumeración disponible: se cae a las cuentas conocidas.
    }
  }
  const known = listKnownAccountIds()
  const names = new Set<string>([ANON_DB_NAME, ANON_BACKUP_DB_NAME])
  for (const id of known) {
    names.add(dbNameFor(id))
    names.add(backupDbNameFor(id))
  }
  return { names: [...names], enumerated: false }
}

export const hasOtherAccountUnsyncedData = async (activeAccountId: string | null): Promise<boolean> => {
  try {
    const { names } = await listGymLabDatabaseNames()
    const activeDb = isValidAccountId(activeAccountId) ? dbNameFor(activeAccountId) : null
    for (const name of names) {
      if (!isAccountDbName(name) || name === activeDb) continue
      if (await inspectAccountDbPending(name)) return true
    }
    return false
  } catch {
    return true
  }
}
