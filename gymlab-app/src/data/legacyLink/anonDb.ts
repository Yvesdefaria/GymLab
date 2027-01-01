// Lectura/escritura cruda de la base anónima para el vínculo (F150 U7): nunca crea
// la base, nunca migra y nunca abre una conexión Dexie con hooks de sync. Sirve
// para exportar la copia de seguridad completa, leer recuentos sin tocar semillas
// y vaciar la base al final del vínculo.
// El tiempo límite solo cubre abrir o una conexión bloqueada: una lectura o
// escritura de datos espera mientras avanza (un teléfono lento con años de datos
// no puede rendirse a los 3 s). Los fallos reales salen como error tipado con su
// causa, nunca como «base vacía».
import { ANON_DB_NAME } from '@/domain/accountDb'
import { USER_META_KEYS, USER_DATA_TABLES } from '@/domain/accountCohort'
import { SUPPLEMENT_SEED } from '@/domain/supplements'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import { META_KEYS } from '@/domain/metaKeys'
import { withTimeout } from '@/lib/withTimeout'
import { LegacyLinkStorageError } from './errors'

const OPEN_TIMEOUT_MS = 3000

export interface RawDatabase {
  name: string
  stores: string[]
  tables: Record<string, Record<string, unknown>[]>
}

export interface RawUserCounts {
  workouts: number
  customRoutines: number
  bodyWeightDays: number
  mealEntries: number
  photos: number
  totalUserRows: number
  hasData: boolean
}

type IdbWithList = IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> }
const factory = (): IdbWithList | undefined => globalThis.indexedDB as IdbWithList | undefined

export const anonDbExists = async (name: string = ANON_DB_NAME): Promise<boolean> => {
  const idb = factory()
  if (!idb) return false
  if (typeof idb.databases === 'function') {
    try {
      const infos = await withTimeout(idb.databases(), OPEN_TIMEOUT_MS, 'anon-list-timeout')
      return infos.some((info) => info.name === name)
    } catch {
      // Sin enumeración se intenta abrir.
    }
  }
  return true
}

// Abrir es lo único que puede agotar el tiempo o quedar bloqueado; la causa se
// conserva en el error tipado.
const openExisting = (name: string): Promise<IDBDatabase | null> =>
  new Promise((resolve, reject) => {
    const idb = factory()
    if (!idb) {
      resolve(null)
      return
    }
    let settled = false
    let upgradeAttempted = false
    const operation = `anon-open:${name}`
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new LegacyLinkStorageError({ code: 'open-timeout', operation }))
    }, OPEN_TIMEOUT_MS)
    let request: IDBOpenDBRequest
    try {
      request = idb.open(name)
    } catch (error) {
      clearTimeout(timer)
      reject(new LegacyLinkStorageError({ code: 'open-failed', operation, cause: error }))
      return
    }
    request.onupgradeneeded = () => {
      upgradeAttempted = true
      try {
        request.transaction?.abort()
      } catch {
        // Ya cerrada.
      }
    }
    request.onsuccess = () => {
      if (settled) {
        request.result.close()
        return
      }
      settled = true
      clearTimeout(timer)
      resolve(request.result)
    }
    request.onerror = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (upgradeAttempted) resolve(null)
      else {
        reject(
          new LegacyLinkStorageError({
            code: 'open-failed',
            operation,
            cause: request.error ?? undefined,
          }),
        )
      }
    }
    request.onblocked = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new LegacyLinkStorageError({ code: 'open-blocked', operation }))
    }
  })

const closeQuietly = (database: IDBDatabase | null): void => {
  try {
    database?.close()
  } catch {
    // Ya cerrada.
  }
}

// Transacción de solo lectura que espera hasta completar: sin corte de tiempo.
const readAllStores = (
  database: IDBDatabase,
  stores: string[],
): Promise<Record<string, Record<string, unknown>[]>> =>
  new Promise((resolve, reject) => {
    const tables: Record<string, Record<string, unknown>[]> = {}
    if (stores.length === 0) {
      resolve(tables)
      return
    }
    let tx: IDBTransaction
    try {
      tx = database.transaction(stores, 'readonly')
    } catch (error) {
      reject(error)
      return
    }
    tx.oncomplete = () => resolve(tables)
    tx.onerror = () => reject(tx.error ?? new Error('anon-read-error'))
    tx.onabort = () => reject(tx.error ?? new Error('anon-read-abort'))
    for (const store of stores) {
      try {
        const request = tx.objectStore(store).getAll()
        request.onsuccess = () => {
          tables[store] = request.result as Record<string, unknown>[]
        }
      } catch (error) {
        reject(error)
        return
      }
    }
  })

export const readAnonDatabase = async (
  name: string = ANON_DB_NAME,
): Promise<RawDatabase | null> => {
  if (!(await anonDbExists(name))) return null
  let database: IDBDatabase | null = null
  try {
    database = await openExisting(name)
    if (!database) return null
    const stores = Array.from(database.objectStoreNames)
    try {
      const tables = await readAllStores(database, stores)
      return { name, stores, tables }
    } catch (error) {
      throw new LegacyLinkStorageError({
        code: 'read-failed',
        operation: `anon-read:${name}`,
        cause: error,
      })
    }
  } finally {
    closeQuietly(database)
  }
}

const emptyCounts = (): RawUserCounts => ({
  workouts: 0,
  customRoutines: 0,
  bodyWeightDays: 0,
  mealEntries: 0,
  photos: 0,
  totalUserRows: 0,
  hasData: false,
})

const countsFrom = (
  countOf: (table: string) => number,
  routines: Record<string, unknown>[],
  profile: Record<string, unknown> | undefined,
  metaRows: Record<string, unknown>[],
): RawUserCounts => {
  const customRoutines = routines.filter(
    (row) => typeof row.id === 'number' && row.id >= CUSTOM_ID_BASE,
  ).length
  const totalUserRows = USER_DATA_TABLES.reduce((sum, table) => sum + countOf(table), 0)
  const profileEdited =
    profile !== undefined && (profile.displayName !== 'Atleta' || profile.weeklyGoal !== 3)
  const userMetaKeys = USER_META_KEYS.filter((key) => {
    const row = metaRows.find((entry) => entry.key === key)
    if (!row) return false
    if (key === META_KEYS.onboardingDone) return row.value === 'true'
    return true
  })
  const hasData =
    totalUserRows > 0 ||
    customRoutines > 0 ||
    countOf('activeProgram') > 0 ||
    countOf('supplements') > SUPPLEMENT_SEED.length ||
    profileEdited ||
    userMetaKeys.length > 0
  return {
    workouts: countOf('workouts'),
    customRoutines,
    bodyWeightDays: countOf('bodyWeight'),
    mealEntries: countOf('mealEntries'),
    photos: countOf('progressPhotos'),
    totalUserRows,
    hasData,
  }
}

export const rawUserCounts = (raw: RawDatabase | null): RawUserCounts => {
  if (!raw) return emptyCounts()
  return countsFrom(
    (table) => raw.tables[table]?.length ?? 0,
    raw.tables.routines ?? [],
    raw.tables.profile?.[0],
    raw.tables.meta ?? [],
  )
}

// Recuentos ligeros (sin cargar filas grandes como fotos) para la hoja de vínculo.
export const readAnonCounts = async (name: string = ANON_DB_NAME): Promise<RawUserCounts> => {
  if (!(await anonDbExists(name))) return emptyCounts()
  let database: IDBDatabase | null = null
  try {
    database = await openExisting(name)
    if (!database) return emptyCounts()
    const stores = new Set(Array.from(database.objectStoreNames))
    const countStores = [...USER_DATA_TABLES, 'activeProgram', 'supplements'].filter((store) =>
      stores.has(store),
    )
    const readStores = ['routines', 'meta', 'profile'].filter((store) => stores.has(store))
    const names = [...new Set([...countStores, ...readStores])]
    if (names.length === 0) return emptyCounts()
    const counts: Record<string, number> = {}
    const rawRows: Record<string, Record<string, unknown>[]> = {}
    try {
      await new Promise<void>((resolve, reject) => {
        let tx: IDBTransaction
        try {
          tx = database!.transaction(names, 'readonly')
        } catch (error) {
          reject(error)
          return
        }
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('anon-counts-error'))
        tx.onabort = () => reject(tx.error ?? new Error('anon-counts-abort'))
        try {
          for (const store of countStores) {
            const request = tx.objectStore(store).count()
            request.onsuccess = () => {
              counts[store] = request.result
            }
          }
          for (const store of readStores) {
            const request = tx.objectStore(store).getAll()
            request.onsuccess = () => {
              rawRows[store] = request.result as Record<string, unknown>[]
            }
          }
        } catch (error) {
          reject(error)
        }
      })
    } catch (error) {
      throw new LegacyLinkStorageError({
        code: 'read-failed',
        operation: `anon-counts:${name}`,
        cause: error,
      })
    }
    return countsFrom(
      (table) => counts[table] ?? 0,
      rawRows.routines ?? [],
      rawRows.profile?.[0],
      rawRows.meta ?? [],
    )
  } finally {
    closeQuietly(database)
  }
}

export interface RawAnonEntry {
  key: IDBValidKey
  row: Record<string, unknown>
}

export interface RawAnonWithKeys {
  stores: string[]
  entries: Record<string, RawAnonEntry[]>
}

const keyText = (key: IDBValidKey): string => {
  if (Array.isArray(key)) return JSON.stringify(key.map((part) => keyText(part as IDBValidKey)))
  return `${typeof key}:${String(key)}`
}

const stableRowText = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableRowText).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const rec = value as Record<string, unknown>
    return `{${Object.keys(rec)
      .sort()
      .filter((key) => rec[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableRowText(rec[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

// Lectura cruda con claves primarias: el vaciado comprueba en la MISMA transacción
// rw que lo que borra es exactamente lo que ya se unió/copió.
export const readAnonDatabaseWithKeys = async (
  name: string = ANON_DB_NAME,
): Promise<RawAnonWithKeys | null> => {
  if (!(await anonDbExists(name))) return null
  let database: IDBDatabase | null = null
  try {
    database = await openExisting(name)
    if (!database) return null
    const stores = Array.from(database.objectStoreNames)
    const entries: Record<string, RawAnonEntry[]> = {}
    if (stores.length === 0) return { stores, entries }
    await new Promise<void>((resolve, reject) => {
      let tx: IDBTransaction
      try {
        tx = database!.transaction(stores, 'readonly')
      } catch (error) {
        reject(error)
        return
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('anon-read-error'))
      tx.onabort = () => reject(tx.error ?? new Error('anon-read-abort'))
      for (const store of stores) {
        entries[store] = []
        try {
          const keysReq = tx.objectStore(store).getAllKeys()
          const rowsReq = tx.objectStore(store).getAll()
          rowsReq.onsuccess = () => {
            const keys = (keysReq.result ?? []) as IDBValidKey[]
            const rows = (rowsReq.result ?? []) as Record<string, unknown>[]
            entries[store] = rows.map((row, index) => ({ key: keys[index], row }))
          }
        } catch (error) {
          reject(error)
          return
        }
      }
    })
    return { stores, entries }
  } catch (error) {
    throw new LegacyLinkStorageError({
      code: 'read-failed',
      operation: `anon-read:${name}`,
      cause: error,
    })
  } finally {
    closeQuietly(database)
  }
}

// Vacía solo las filas confirmadas (idénticas a lo ya unido/copiado), en una sola
// transacción rw sobre la base anónima. Cualquier fila nueva o cambiada entre la
// unión y el vaciado se conserva (se vuelve a unir en la ronda siguiente).
export const clearAnonConfirmedRows = async (
  name: string,
  confirmed: Record<string, RawAnonEntry[]>,
): Promise<{ remaining: number }> => {
  if (!(await anonDbExists(name))) return { remaining: 0 }
  const wanted = new Map<string, Map<string, string>>()
  for (const [store, list] of Object.entries(confirmed)) {
    const byKey = new Map<string, string>()
    for (const entry of list) byKey.set(keyText(entry.key), stableRowText(entry.row))
    wanted.set(store, byKey)
  }
  let database: IDBDatabase | null = null
  try {
    database = await openExisting(name)
    if (!database) return { remaining: 0 }
    const stores = Array.from(database.objectStoreNames)
    if (stores.length === 0) return { remaining: 0 }
    let remaining = 0
    await new Promise<void>((resolve, reject) => {
      let tx: IDBTransaction
      try {
        tx = database!.transaction(stores, 'readwrite')
      } catch (error) {
        reject(error)
        return
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('anon-clear-error'))
      tx.onabort = () => reject(tx.error ?? new Error('anon-clear-abort'))
      for (const store of stores) {
        const expected = wanted.get(store)
        try {
          const objectStore = tx.objectStore(store)
          const keysReq = objectStore.getAllKeys()
          const rowsReq = objectStore.getAll()
          rowsReq.onsuccess = () => {
            const keys = (keysReq.result ?? []) as IDBValidKey[]
            const rows = (rowsReq.result ?? []) as Record<string, unknown>[]
            for (let i = 0; i < rows.length; i += 1) {
              const key = keys[i]
              const want = expected?.get(keyText(key))
              if (want !== undefined && want === stableRowText(rows[i])) {
                objectStore.delete(key)
              } else {
                remaining += 1
              }
            }
          }
        } catch (error) {
          reject(error)
          return
        }
      }
    })
    return { remaining }
  } catch (error) {
    throw new LegacyLinkStorageError({
      code: 'clear-failed',
      operation: `anon-clear:${name}`,
      cause: error,
    })
  } finally {
    closeQuietly(database)
  }
}

export const clearAnonDatabase = async (name: string = ANON_DB_NAME): Promise<void> => {
  if (!(await anonDbExists(name))) return
  let database: IDBDatabase | null = null
  try {
    database = await openExisting(name)
    if (!database) return
    const stores = Array.from(database.objectStoreNames)
    if (stores.length === 0) return
    try {
      await new Promise<void>((resolve, reject) => {
        let tx: IDBTransaction
        try {
          tx = database!.transaction(stores, 'readwrite')
        } catch (error) {
          reject(error)
          return
        }
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('anon-clear-error'))
        tx.onabort = () => reject(tx.error ?? new Error('anon-clear-abort'))
        try {
          for (const store of stores) tx.objectStore(store).clear()
        } catch (error) {
          reject(error)
        }
      })
    } catch (error) {
      throw new LegacyLinkStorageError({
        code: 'clear-failed',
        operation: `anon-clear:${name}`,
        cause: error,
      })
    }
  } finally {
    closeQuietly(database)
  }
}
