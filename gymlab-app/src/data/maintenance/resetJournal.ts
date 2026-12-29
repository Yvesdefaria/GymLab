// F148.8: marca durable del reset. Android guarda localStorage en disco cerca de 1 s
// después de escribirlo e IndexedDB antes: si la app se cierra en ese rato, las bases ya no
// están pero la marca de localStorage nunca existió y vuelven claves viejas. Por eso la
// marca vive también en una base propia, escrita antes de borrar y quitada un rato después
// de arrancar. Sin reset en curso esa base no existe y no se abre nada.
import { RESET_SAME_RUN_STORAGE_KEY } from '@/contracts/storage'
import { withTimeout } from '@/lib/withTimeout'

// wiping: falta el borrado entero · settling: terminado, pero localStorage puede no haber
// llegado a disco · pending: solo queda reintentar `names`.
export type ResetPhase = 'wiping' | 'settling' | 'pending'
export interface ResetJournal {
  phase: ResetPhase
  names: string[]
}

const DB_NAME = 'GymLabReset'
const STORE = 'journal'
const KEY = 'state'
const TIMEOUT_MS = 3000
// Margen holgado sobre el ~1 s que tarda el WebView en guardar localStorage.
export const RESET_SETTLE_MS = 3000

type IdbWithList = IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> }
const factory = (): IdbWithList | undefined => globalThis.indexedDB as IdbWithList | undefined

// Sin enumeración no habría forma de encontrarla sin crearla: queda la de localStorage.
const supported = (): boolean => typeof factory()?.databases === 'function'

export const resetJournalExists = async (): Promise<boolean> => {
  if (!supported()) return false
  try {
    const list = await withTimeout(factory()!.databases!(), TIMEOUT_MS, 'journal-list-timeout')
    return list.some((info) => info.name === DB_NAME)
  } catch {
    return false
  }
}

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    let late = false
    const timer = setTimeout(() => {
      late = true
      reject(new Error('journal-open-timeout'))
    }, TIMEOUT_MS)
    const request = factory()!.open(DB_NAME, 1)
    request.onupgradeneeded = () => void request.result.createObjectStore(STORE)
    request.onsuccess = () => {
      clearTimeout(timer)
      if (late) request.result.close()
      else resolve(request.result)
    }
    request.onerror = () => {
      clearTimeout(timer)
      reject(request.error ?? new Error('journal-open-error'))
    }
  })

const run = async <T>(
  mode: IDBTransactionMode,
  step: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> => {
  const database = await open()
  try {
    return await withTimeout(
      new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(STORE, mode)
        const request = step(transaction.objectStore(STORE))
        transaction.oncomplete = () => resolve(request.result)
        transaction.onerror = () => reject(transaction.error ?? new Error('journal-error'))
        transaction.onabort = () => reject(transaction.error ?? new Error('journal-abort'))
      }),
      TIMEOUT_MS,
      'journal-timeout',
    )
  } finally {
    database.close()
  }
}

export const readResetJournal = async (): Promise<ResetJournal | null> => {
  if (!(await resetJournalExists())) return null
  try {
    const value = (await run('readonly', (store) => store.get(KEY))) as Partial<ResetJournal> | undefined
    if (value?.phase !== 'wiping' && value?.phase !== 'settling' && value?.phase !== 'pending') return null
    const names = Array.isArray(value.names) ? value.names.filter((name) => typeof name === 'string') : []
    return { phase: value.phase, names }
  } catch {
    return null
  }
}

export const writeResetJournal = async (journal: ResetJournal): Promise<void> => {
  if (!supported()) return
  await run('readwrite', (store) => store.put(journal, KEY))
}

export const clearResetJournal = async (): Promise<void> => {
  if (!(await resetJournalExists())) return
  await withTimeout(
    new Promise<void>((resolve, reject) => {
      const request = factory()!.deleteDatabase(DB_NAME)
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error ?? new Error('journal-delete-error'))
    }),
    TIMEOUT_MS,
    'journal-delete-timeout',
  )
}

// localStorage ya llegó a disco: la marca se quita, o queda solo con lo pendiente.
export const settleReset = async (): Promise<void> => {
  const journal = await readResetJournal()
  if (journal?.phase !== 'settling') return
  if (journal.names.length === 0) await clearResetJournal()
  else await writeResetJournal({ phase: 'pending', names: journal.names })
}

// Distingue la recarga que hace el propio reset (sessionStorage sigue) de un arranque tras
// cerrarse la app (sessionStorage se pierde y localStorage pudo volver atrás).
export const isSameRun = (): boolean => {
  try {
    return globalThis.sessionStorage?.getItem(RESET_SAME_RUN_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export const markSameRun = (value: boolean): void => {
  try {
    if (value) globalThis.sessionStorage?.setItem(RESET_SAME_RUN_STORAGE_KEY, '1')
    else globalThis.sessionStorage?.removeItem(RESET_SAME_RUN_STORAGE_KEY)
  } catch {
    // Sin sessionStorage el arranque repite la limpieza de claves; no toca bases.
  }
}
