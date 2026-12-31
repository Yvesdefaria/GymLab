// Lectura/escritura cruda de la base anónima para el vínculo (F150 U7): nunca crea
// la base, nunca migra y nunca abre una conexión Dexie con hooks de sync. Sirve
// para exportar la copia de seguridad completa, leer recuentos sin tocar semillas
// y vaciar la base al final del vínculo.
import { ANON_DB_NAME } from '@/domain/accountDb'
import { USER_META_KEYS, USER_DATA_TABLES } from '@/domain/accountCohort'
import { SUPPLEMENT_SEED } from '@/domain/supplements'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import { META_KEYS } from '@/domain/metaKeys'
import { withTimeout } from '@/lib/withTimeout'

const TIMEOUT_MS = 3000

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
      const infos = await withTimeout(idb.databases(), TIMEOUT_MS, 'anon-list-timeout')
      return infos.some((info) => info.name === name)
    } catch {
      // Sin enumeración se intenta abrir.
    }
  }
  return true
}

const openExisting = (name: string): Promise<IDBDatabase | null> =>
  new Promise((resolve, reject) => {
    const idb = factory()
    if (!idb) {
      resolve(null)
      return
    }
    let settled = false
    let upgradeAttempted = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('anon-open-timeout'))
    }, TIMEOUT_MS)
    let request: IDBOpenDBRequest
    try {
      request = idb.open(name)
    } catch (error) {
      clearTimeout(timer)
      reject(error)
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
      else reject(request.error ?? new Error('anon-open-error'))
    }
    request.onblocked = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new Error('anon-open-blocked'))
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
    const tables: Record<string, Record<string, unknown>[]> = {}
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const tx = database!.transaction(stores.length > 0 ? stores : ['__none__'], 'readonly')
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('anon-read-error'))
        tx.onabort = () => reject(tx.error ?? new Error('anon-read-abort'))
        for (const store of stores) {
          const request = tx.objectStore(store).getAll()
          request.onsuccess = () => {
            tables[store] = request.result as Record<string, unknown>[]
          }
        }
      }),
      TIMEOUT_MS,
      'anon-read-timeout',
    )
    return { name, stores, tables }
  } catch {
    return null
  } finally {
    try {
      database?.close()
    } catch {
      // Ya cerrada.
    }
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
    const counts: Record<string, number> = {}
    const rawRows: Record<string, Record<string, unknown>[]> = {}
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const names = [...new Set([...countStores, ...readStores])]
        if (names.length === 0) {
          resolve()
          return
        }
        const tx = database!.transaction(names, 'readonly')
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('anon-counts-error'))
        tx.onabort = () => reject(tx.error ?? new Error('anon-counts-abort'))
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
      }),
      TIMEOUT_MS,
      'anon-counts-timeout',
    )
    return countsFrom(
      (table) => counts[table] ?? 0,
      rawRows.routines ?? [],
      rawRows.profile?.[0],
      rawRows.meta ?? [],
    )
  } catch {
    return emptyCounts()
  } finally {
    try {
      database?.close()
    } catch {
      // Ya cerrada.
    }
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
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const tx = database!.transaction(stores, 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('anon-clear-error'))
        tx.onabort = () => reject(tx.error ?? new Error('anon-clear-abort'))
        for (const store of stores) tx.objectStore(store).clear()
      }),
      TIMEOUT_MS,
      'anon-clear-timeout',
    )
  } finally {
    try {
      database?.close()
    } catch {
      // Ya cerrada.
    }
  }
}
