// Propósito: F150 U7 T3b — en un teléfono lento, las lecturas y escrituras de IndexedDB del vínculo (base anónima, copia y diario) esperan mientras avanzan; solo la apertura o una conexión bloqueada pueden agotar el tiempo, y el error tipado conserva la causa. Base grande (10.000 series y 20 fotos) con tiempo y memoria razonables.
// Cubre: F150 U7 T3b (S5, S6, S8) · Ejecutar: npx vitest run tests/unit/data/cuenta/legacyLinkSlowStorage.test.ts
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import Dexie from 'dexie'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { ANON_DB_NAME, backupDbNameFor } from '@/domain/accountDb'
import { clearAnonDatabase, readAnonCounts, readAnonDatabase } from '@/data/legacyLink/anonDb'
import {
  deleteLegacyLinkJournalDatabase,
  readLegacyLinkJournal,
  writeLegacyLinkJournal,
} from '@/data/legacyLink/journal'
import { saveVerifiedSafetyCopy } from '@/data/legacyLink/safetyCopy'
import { LegacyLinkStorageError } from '@/data/legacyLink/errors'

const SLOW_MS = 3100 // por encima del viejo corte de 3 s
const OLD = '2025-01-01T08:00:00.000Z'
const JOURNAL_DB = 'GymLabLinkJournal'
const WORKOUTS = 500
const SETS = 10_000
const PHOTOS = 20
const PHOTO_BYTES = 100_000

const anon = createDb(ANON_DB_NAME)

const heapMb = (bytes: number): number => Math.round((bytes / (1024 * 1024)) * 10) / 10

type TransactionProto = { transaction: (...args: unknown[]) => IDBTransaction }

// Retrasa la entrega de `oncomplete` de las transacciones de una base: simula un
// disco lento sin tocar la apertura ni la cola de la transacción.
const installSlowTransactions = (dbName: string, delayMs: number): (() => void) => {
  const proto = IDBDatabase.prototype as unknown as TransactionProto
  const original = proto.transaction
  proto.transaction = function (this: IDBDatabase, ...args: unknown[]): IDBTransaction {
    const tx = original.apply(this, args)
    if (this.name === dbName) {
      let handler: ((ev: Event) => void) | null = null
      Object.defineProperty(tx, 'oncomplete', {
        configurable: true,
        get: () =>
          handler
            ? (ev: Event) => {
                setTimeout(() => handler?.(ev), delayMs)
              }
            : null,
        set: (fn: ((ev: Event) => void) | null) => {
          handler = fn
        },
      })
    }
    return tx
  }
  return () => {
    proto.transaction = original
  }
}

const putRawMany = async (
  db: GymLabDB,
  tables: Record<string, Record<string, unknown>[]>,
): Promise<void> => {
  const idb = db.backendDB()
  await new Promise<void>((resolve, reject) => {
    const names = Object.keys(tables)
    const tx = idb.transaction(names, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
    for (const [name, rows] of Object.entries(tables)) {
      const store = tx.objectStore(name)
      for (const row of rows) store.put(row)
    }
  })
}

const seedLargeAnon = async (): Promise<void> => {
  applyMigrations(anon)
  await anon.open()
  const workouts: Record<string, unknown>[] = []
  for (let id = 1; id <= WORKOUTS; id += 1) {
    workouts.push({
      id,
      uid: `0190a000-0000-7000-8000-${String(id).padStart(12, '0')}`,
      startedAt: OLD,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2025-01-01',
      notes: '',
      updatedAt: OLD,
    })
  }
  const sets: Record<string, unknown>[] = []
  for (let id = 1; id <= SETS; id += 1) {
    sets.push({
      id,
      uid: `0190a100-0000-7000-8000-${String(id).padStart(12, '0')}`,
      workoutId: Math.ceil(id / (SETS / WORKOUTS)),
      exerciseId: (id % 40) + 1,
      setNumber: (id % 5) + 1,
      weightKg: 42.5,
      reps: 10,
      completed: true,
      createdAt: OLD,
      updatedAt: OLD,
    })
  }
  const photoData = 'data:image/jpeg;base64,' + 'A'.repeat(PHOTO_BYTES)
  const photos: Record<string, unknown>[] = []
  for (let id = 1; id <= PHOTOS; id += 1) {
    photos.push({
      id,
      localDate: `2025-01-${String(id).padStart(2, '0')}`,
      frontUri: photoData,
      sideUri: null,
      backUri: null,
      createdAt: OLD,
    })
  }
  await putRawMany(anon, {
    workouts,
    workoutSets: sets,
    progressPhotos: photos,
    routines: [
      {
        id: 10001,
        uid: '0190a200-0000-7000-8000-000000000001',
        slug: 'propia',
        title: 'Propia',
        objective: 'hipertrofia',
        level: 'principiante',
        description: '',
        daysCount: 1,
        isCustom: true,
        updatedAt: OLD,
      },
    ],
    meta: [{ key: 'onboardingDone', value: 'true', updatedAt: OLD }],
  })
}

const cleanup = async (accountIds: string[]): Promise<void> => {
  try {
    anon.close()
  } catch {
    // ya cerrada
  }
  for (const name of [ANON_DB_NAME, ...accountIds.map((id) => backupDbNameFor(id))]) {
    try {
      await Dexie.delete(name)
    } catch {
      // ausente
    }
  }
}

afterAll(async () => {
  await deleteLegacyLinkJournalDatabase()
  await cleanup([])
})

describe('F150 U7 · almacenamiento lento del vínculo', () => {
  it('lee, copia y vacía una base grande con transacciones de más de 3 s sin rendirse ni tragar la causa', async () => {
    await seedLargeAnon()
    const accountId = randomUUID()
    const restore = installSlowTransactions(ANON_DB_NAME, SLOW_MS)
    try {
      const readStarted = performance.now()
      const raw = await readAnonDatabase()
      const readMs = performance.now() - readStarted
      expect(raw?.tables.workoutSets?.length).toBe(SETS)
      expect(raw?.tables.progressPhotos?.length).toBe(PHOTOS)
      expect(raw?.tables.workouts?.length).toBe(WORKOUTS)

      const counts = await readAnonCounts()
      expect(counts.workouts).toBe(WORKOUTS)
      expect(counts.photos).toBe(PHOTOS)
      expect(counts.hasData).toBe(true)

      const heapBefore = process.memoryUsage().heapUsed
      const copyStarted = performance.now()
      const outcome = await saveVerifiedSafetyCopy({
        accountId,
        now: new Date('2026-12-31T10:00:00.000Z'),
      })
      const copyMs = performance.now() - copyStarted
      const heapDelta = process.memoryUsage().heapUsed - heapBefore
      expect(outcome.tables.workoutSets).toBe(SETS)
      expect(outcome.tables.progressPhotos).toBe(PHOTOS)
      expect(copyMs).toBeLessThan(15_000)
      expect(readMs).toBeLessThan(15_000)
      expect(heapDelta).toBeLessThan(600 * 1024 * 1024)
      // eslint-disable-next-line no-console
      console.log(
        `[slow-storage] lectura=${Math.round(readMs)} ms copia=${Math.round(copyMs)} ms heap=${heapMb(heapDelta)} MB series=${SETS} fotos=${PHOTOS}`,
      )

      await clearAnonDatabase()
    } finally {
      restore()
    }
    expect((await readAnonCounts()).hasData).toBe(false)
    expect(await readAnonDatabase().then((value) => value?.tables.workoutSets?.length ?? 0)).toBe(0)
    await cleanup([accountId])
  }, 90_000)

  it('si IndexedDB falla de verdad, el error es tipado y conserva la causa (no devuelve la base por vacía)', async () => {
    await seedLargeAnon()
    const boom = new Error('io-error-de-lectura')
    const storeProto = IDBObjectStore.prototype as unknown as {
      getAll: (...args: unknown[]) => IDBRequest
      clear: (...args: unknown[]) => IDBRequest
    }
    const originalGetAll = storeProto.getAll
    storeProto.getAll = () => {
      throw boom
    }
    try {
      const readError = await readAnonDatabase().then(
        () => null,
        (error: unknown) => error,
      )
      expect(readError).toBeInstanceOf(LegacyLinkStorageError)
      expect((readError as LegacyLinkStorageError).code).toBe('read-failed')
      expect((readError as LegacyLinkStorageError).cause).toBe(boom)
      const countsError = await readAnonCounts().then(
        () => null,
        (error: unknown) => error,
      )
      expect(countsError).toBeInstanceOf(LegacyLinkStorageError)
      expect((countsError as LegacyLinkStorageError).code).toBe('read-failed')
      expect((countsError as LegacyLinkStorageError).cause).toBe(boom)
    } finally {
      storeProto.getAll = originalGetAll
    }

    const clearBoom = new Error('io-error-de-vaciado')
    const originalClear = storeProto.clear
    storeProto.clear = () => {
      throw clearBoom
    }
    try {
      const clearError = await clearAnonDatabase().then(
        () => null,
        (error: unknown) => error,
      )
      expect(clearError).toBeInstanceOf(LegacyLinkStorageError)
      expect((clearError as LegacyLinkStorageError).code).toBe('clear-failed')
      expect((clearError as LegacyLinkStorageError).cause).toBe(clearBoom)
    } finally {
      storeProto.clear = originalClear
    }
  }, 30_000)

  it('el diario del vínculo espera a una escritura lenta (más de 3 s) y no pierde el diario', async () => {
    const accountId = randomUUID()
    const restore = installSlowTransactions(JOURNAL_DB, SLOW_MS)
    try {
      await writeLegacyLinkJournal({
        accountId,
        phase: 'undecided',
        createdAt: OLD,
        updatedAt: OLD,
      })
      const journal = await readLegacyLinkJournal(accountId)
      expect(journal?.phase).toBe('undecided')
    } finally {
      restore()
      await deleteLegacyLinkJournalDatabase()
    }
  }, 60_000)
})
