// F150 U7: claves de navegador del usuario (metas, equipamiento, entreno activo,
// borradores) que se mueven a la base de la cuenta al vincular. El storage global
// no se comparte entre cuentas: al cambiar de cuenta o cerrar sesión se archivan en
// la base de la cuenta y se quitan; al arrancar una cuenta se restauran antes de
// que monten las pantallas (carryDeviceMeta corre en el arranque mínimo).
import Dexie from 'dexie'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { SyncStateRow } from '@/domain/sync'
import { MOVED_STORAGE_KEYS, isAuthSessionStorageKey } from '@/domain/legacyLink'
import { STORAGE_KEYS, type StorageKey } from '@/contracts/storage'
import { listStorageKeys, localStorageOrNull, type SafeStorage } from '@/data/browserStorage'

const PREFIX = 'clientStorage:'

export const clientStorageStateKey = (key: string): string => `${PREFIX}${key}`

export const MOVE_KEY_SET = new Set<string>(MOVED_STORAGE_KEYS.map((key) => STORAGE_KEYS[key]))

export const readBrowserStorageSnapshot = (
  storage: SafeStorage | undefined = localStorageOrNull(),
): Record<string, string> => {
  const out: Record<string, string> = {}
  if (!storage) return out
  for (const key of MOVE_KEY_SET) {
    try {
      const value = storage.getItem(key)
      if (typeof value === 'string') out[key] = value
    } catch {
      // Storage bloqueado: no hay valor que copiar.
    }
  }
  return out
}

export const removeBrowserStorageKeys = (
  keys: readonly string[],
  storage: SafeStorage | undefined = localStorageOrNull(),
): void => {
  if (!storage) return
  for (const key of keys) {
    if (isAuthSessionStorageKey(key)) continue
    try {
      storage.removeItem(key)
    } catch {
      // Best-effort por clave.
    }
  }
}

export const clearMovedBrowserStorage = (
  storage: SafeStorage | undefined = localStorageOrNull(),
): void => {
  removeBrowserStorageKeys([...MOVE_KEY_SET], storage)
}

type SyncStateAccess = {
  get(key: string): Promise<unknown>
  put(row: unknown): Promise<unknown>
  toArray(): Promise<unknown[]>
}

const stateOf = (db: doubleDb): SyncStateAccess => db.table('syncState') as unknown as SyncStateAccess

type doubleDb = GymLabDB | Dexie

// Guarda las claves movidas en la base de la cuenta (filas de syncState, sin
// sincronizarse) y las quita del storage global. Si el storage tenía una clave y
// la base ya tenía un valor guardado, gana el valor actual del teléfono (es el
// que la persona acaba de usar en esta cuenta).
export const archiveBrowserStorageToAccount = async (
  db: GymLabDB,
  storage: SafeStorage | undefined = localStorageOrNull(),
): Promise<string[]> => {
  const snapshot = readBrowserStorageSnapshot(storage)
  const keys = Object.keys(snapshot)
  if (keys.length === 0) return []
  const table = db.table('syncState')
  await db.transaction('rw', table, async () => {
    for (const key of keys) {
      await table.put({
        key: clientStorageStateKey(key),
        clientStorageValue: snapshot[key],
      } as SyncStateRow)
    }
  })
  removeBrowserStorageKeys(keys, storage)
  return keys
}

// Devuelve a localStorage las claves de usuario de una copia descargada (F150 U7):
// solo las de la política de claves movidas; nunca credenciales ni claves ajenas.
export const restoreBrowserStorageFromRows = (
  rows: unknown,
  storage: SafeStorage | undefined = localStorageOrNull(),
): string[] => {
  if (!storage || !Array.isArray(rows)) return []
  const restored: string[] = []
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue
    const record = item as { key?: unknown; value?: unknown }
    if (typeof record.key !== 'string' || typeof record.value !== 'string') continue
    const key = record.key
    if (!MOVE_KEY_SET.has(key) || isAuthSessionStorageKey(key)) continue
    try {
      storage.setItem(key, record.value)
      restored.push(key)
    } catch {
      // Storage lleno o bloqueado: se conserva el archivo descargado.
    }
  }
  return restored
}

export const readArchivedBrowserStorage = async (
  db: doubleDb,
): Promise<Record<string, string>> => {
  const out: Record<string, string> = {}
  try {
    const rows = (await stateOf(db).toArray()) as Array<Partial<SyncStateRow>>
    for (const row of rows) {
      if (typeof row.key !== 'string' || !row.key.startsWith(PREFIX)) continue
      if (typeof row.clientStorageValue !== 'string') continue
      const key = row.key.slice(PREFIX.length)
      if (!MOVE_KEY_SET.has(key)) continue
      out[key] = row.clientStorageValue
    }
  } catch {
    // Base sin syncState o ilegible: no hay nada que restaurar.
  }
  return out
}

// Restaura las claves movidas en localStorage. No pisa credenciales ni claves
// ajenas a la política; solo las que la cuenta tiene archivadas.
export const restoreArchivedBrowserStorage = async (
  db: doubleDb,
  storage: SafeStorage | undefined = localStorageOrNull(),
): Promise<string[]> => {
  if (!storage) return []
  const archived = await readArchivedBrowserStorage(db)
  const restored: string[] = []
  for (const [key, value] of Object.entries(archived)) {
    if (isAuthSessionStorageKey(key)) continue
    try {
      storage.setItem(key, value)
      restored.push(key)
    } catch {
      // Storage lleno o bloqueado: se conserva la copia en la base.
    }
  }
  return restored
}

// Archiva las claves movidas en una base de cuenta existente (cambio de cuenta o
// cierre de sesión) sin abrirla con Dexie si no existe.
export const archiveBrowserStorageForAccountDb = async (
  accountId: string | null,
  dbNameFor: (id: string | null) => string,
  storage: SafeStorage | undefined = localStorageOrNull(),
): Promise<void> => {
  if (!accountId) return
  const dbName = dbNameFor(accountId)
  if (!(await Dexie.exists(dbName))) {
    clearMovedBrowserStorage(storage)
    return
  }
  const db = new Dexie(dbName)
  try {
    await db.open()
    if (!db.tables.some((table) => table.name === 'syncState')) {
      clearMovedBrowserStorage(storage)
      return
    }
    await archiveBrowserStorageToAccount(db as unknown as GymLabDB, storage)
  } catch {
    // Si la base no se puede abrir, al menos no se filtra al storage anónimo.
    clearMovedBrowserStorage(storage)
  } finally {
    db.close()
  }
}

export const allStorageKeysForPolicyTest = (): string[] => listStorageKeys(localStorageOrNull())

export const storageKeyPolicyTable = (): Array<{ key: StorageKey; globalKey: string }> =>
  (Object.keys(STORAGE_KEYS) as StorageKey[]).map((key) => ({
    key,
    globalKey: STORAGE_KEYS[key],
  }))
