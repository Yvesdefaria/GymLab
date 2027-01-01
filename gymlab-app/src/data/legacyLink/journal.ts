// F150 U7: diario durable del vínculo de datos del teléfono con la cuenta.
// Vive en una base IndexedDB aparte (como el diario del reset): la app Android
// vacía localStorage ~1 s después de IndexedDB, así que la marca de cada paso
// (copia, unión, vinculado, vaciado, subida) no puede vivir en localStorage.
// Se abre y se cierra por operación: un cierre a la fuerza deja siempre lo último
// confirmado (cada paso es idempotente).
// El tiempo límite solo cubre abrir o una conexión bloqueada; leer o escribir el
// diario espera mientras avanza y un fallo real sale como error tipado con su causa.
import { withTimeout } from '@/lib/withTimeout'
import { LegacyLinkStorageError } from './errors'
import {
  validateJournalStructure,
  type LegacyLinkJournal,
} from '@/domain/legacyLink'

const DB_NAME = 'GymLabLinkJournal'
const STORE = 'journal'
const OPEN_TIMEOUT_MS = 3000
const listeners = new Set<() => void>()

const notify = (): void => {
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch {
      // Un suscriptor roto no frena el diario.
    }
  }
}

export const subscribeLegacyLinkJournal = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

type IdbWithList = IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> }
const factory = (): IdbWithList | undefined => globalThis.indexedDB as IdbWithList | undefined

const supported = (): boolean => Boolean(factory())

// Abrir es lo único que puede agotar el tiempo o quedar bloqueado.
const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    let settled = false
    const operation = 'link-journal-open'
    const timer = setTimeout(() => {
      settled = true
      reject(new LegacyLinkStorageError({ code: 'open-timeout', operation }))
    }, OPEN_TIMEOUT_MS)
    let request: IDBOpenDBRequest
    try {
      request = factory()!.open(DB_NAME, 1)
    } catch (error) {
      clearTimeout(timer)
      reject(new LegacyLinkStorageError({ code: 'open-failed', operation, cause: error }))
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'accountId' })
    }
    request.onsuccess = () => {
      clearTimeout(timer)
      if (settled) request.result.close()
      else resolve(request.result)
    }
    request.onerror = () => {
      clearTimeout(timer)
      if (settled) return
      settled = true
      reject(
        new LegacyLinkStorageError({
          code: 'open-failed',
          operation,
          cause: request.error ?? undefined,
        }),
      )
    }
    request.onblocked = () => {
      clearTimeout(timer)
      if (settled) return
      settled = true
      reject(new LegacyLinkStorageError({ code: 'open-blocked', operation }))
    }
  })

const withStore = async <T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> => {
  const database = await open()
  const operation = mode === 'readonly' ? 'link-journal-read' : 'link-journal-write'
  const failure = (cause: unknown): LegacyLinkStorageError =>
    new LegacyLinkStorageError({
      code: mode === 'readonly' ? 'read-failed' : 'write-failed',
      operation,
      cause,
    })
  try {
    return await new Promise<T>((resolve, reject) => {
      let request: IDBRequest<T>
      let tx: IDBTransaction
      try {
        tx = database.transaction(STORE, mode)
        request = run(tx.objectStore(STORE))
      } catch (error) {
        reject(failure(error))
        return
      }
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(failure(tx.error ?? new Error('link-journal-tx-error')))
      tx.onabort = () => reject(failure(tx.error ?? new Error('link-journal-tx-abort')))
    })
  } finally {
    try {
      database.close()
    } catch {
      // Ya cerrada.
    }
  }
}

export const readLegacyLinkJournal = async (
  accountId: string,
): Promise<LegacyLinkJournal | null> => {
  if (!supported() || !accountId) return null
  const raw = await withStore('readonly', (store) =>
    store.get(accountId.toLowerCase()) as IDBRequest<unknown>,
  )
  return validateJournalStructure(raw)
}

export const listLegacyLinkJournals = async (): Promise<LegacyLinkJournal[]> => {
  if (!supported()) return []
  const raw = await withStore('readonly', (store) =>
    store.getAll() as IDBRequest<unknown[]>,
  )
  if (!Array.isArray(raw)) return []
  return raw
    .map(validateJournalStructure)
    .filter((entry): entry is LegacyLinkJournal => entry !== null)
}

export const writeLegacyLinkJournal = async (journal: LegacyLinkJournal): Promise<void> => {
  if (!supported()) throw new Error('link-journal-unavailable')
  const record: LegacyLinkJournal = { ...journal, accountId: journal.accountId.toLowerCase() }
  await withStore('readwrite', (store) => store.put(record))
  notify()
}

export const deleteLegacyLinkJournal = async (accountId: string): Promise<void> => {
  if (!supported() || !accountId) return
  try {
    await withStore('readwrite', (store) => store.delete(accountId.toLowerCase()))
    notify()
  } catch {
    // Best-effort: un diario viejo no bloquea el vínculo.
  }
}

// Solo para pruebas: borra la base entera del diario (equivale a un dispositivo
// sin vínculo previo; no se usa en producción).
export const deleteLegacyLinkJournalDatabase = async (): Promise<void> => {
  if (!supported()) return
  try {
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const request = factory()!.deleteDatabase(DB_NAME)
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error ?? new Error('link-journal-delete-error'))
      }),
      OPEN_TIMEOUT_MS,
      'link-journal-delete-timeout',
    )
  } catch {
    // Base ausente o bloqueada: nada que borrar.
  }
  notify()
}

// ¿Hay un vínculo pendiente de decidir o en curso? Lo usa la puerta de arranque
// con sesión para no abrir la base de la cuenta mientras la decisión no existe.
export const hasPendingLegacyLink = async (): Promise<boolean> => {
  const journals = await listLegacyLinkJournals()
  return journals.some(
    (journal) =>
      journal.phase === 'undecided' ||
      journal.phase === 'probing' ||
      journal.phase === 'copying' ||
      journal.phase === 'downloading' ||
      journal.phase === 'merging' ||
      journal.phase === 'linked' ||
      journal.phase === 'emptied' ||
      journal.phase === 'uploading',
  )
}

// F150 U7 T4b (S9): si localStorage no pudo guardar la marca (cuota), el diario en
// IndexedDB es la autoridad: una cuenta que pasó el punto sin retorno ya vinculó.
export const hasCompletedLegacyLinkJournal = async (): Promise<boolean> => {
  const journals = await listLegacyLinkJournals()
  return journals.some(
    (journal) =>
      journal.decision !== undefined &&
      (journal.phase === 'linked' ||
        journal.phase === 'emptied' ||
        journal.phase === 'uploading' ||
        journal.phase === 'done'),
  )
}

export const hasPendingLegacyLinkForAwaited = async (accountId: string): Promise<boolean> => {
  const journal = await readLegacyLinkJournal(accountId)
  return journal !== null && journal.phase !== 'done' && journal.phase !== 'cancelled'
}
