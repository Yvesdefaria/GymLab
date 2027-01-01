// Propósito: F150 U7 T4b (S14, L9) — caos con semillas: cierres, fallos y «Ahora no» + edición + nuevo intento; cada fila del usuario existe siempre en la anónima, la cuenta o la copia verificada, y al final no se pierde, duplica ni queda nada de un intento cancelado.
// Cubre: F150 U7 T4b (S5–S9, S14, L9) · Ejecutar: npx vitest run tests/unit/data/cuenta/legacyLinkChaos.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor, backupDbNameFor, ANON_DB_NAME } from '@/domain/accountDb'
import type { AuthSession } from '@/domain/auth'
import type { LegacyLinkDecision, LegacyLinkJournal, SyncProbeRow, SyncProbeTransport } from '@/domain/legacyLink'
import type { SyncPushTransport } from '@/domain/sync'
import type { SyncPullRow, SyncPullTransport } from '@/domain/syncPull'
import {
  chooseLegacyLink,
  cancelLegacyLink,
  ensureLegacyLinkJournal,
  runLegacyLinkStep,
  type LegacyLinkEngineDeps,
} from '@/data/legacyLink/engine'
import { readLegacyLinkJournal, writeLegacyLinkJournal, deleteLegacyLinkJournalDatabase } from '@/data/legacyLink/journal'
import { readAnonDatabase } from '@/data/legacyLink/anonDb'
import { readLegacyLinkUploadPlan } from '@/data/legacyLink/firstUpload'
import { latestLinkCopyMeta, loadRestoreCopyBackupFile } from '@/data/maintenance/snapshot'

const opened: GymLabDB[] = []
const names = new Set<string>()
const OLD = '2025-01-01T08:00:00.000Z'
const SEEDS = 32
const uidFor = (seed: number, label: string): string => {
  const hex = (seed * 100 + label.length).toString(16).padStart(12, '0').slice(-12)
  const tag = Buffer.from(label).toString('hex').padEnd(12, '0').slice(0, 12)
  return `0190a${hex.slice(1, 4)}-0000-7000-8000-${tag}`.slice(0, 36)
}
const SESSION = (userId: string): AuthSession => ({
  userId,
  email: 'caos@ejemplo.test',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email',
})
const mulberry = (seed: number) => {
  let a = seed * 2654435761
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const storage = () => {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  }
}

const openDb = async (name: string): Promise<GymLabDB> => {
  names.add(name)
  const db = createDb(name)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  opened.push(db)
  return db
}
const closeOpened = (): void => {
  for (const db of opened.splice(0)) {
    try {
      if (db.isOpen()) db.close()
    } catch {
      // ya cerrada
    }
  }
}
const rawPut = async (db: GymLabDB, table: string, rows: Record<string, unknown>[]): Promise<void> => {
  const idb = db.backendDB()
  const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
    const tx = idb.transaction(table, 'readonly')
    const req = tx.objectStore(table).getAllKeys()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(table, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    const store = tx.objectStore(table)
    for (const key of keys) store.delete(key)
    for (const row of rows) store.put(row)
  })
}
const putRaw = async (db: GymLabDB, table: string, row: Record<string, unknown>): Promise<void> => {
  const idb = db.backendDB()
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(table, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error(`put-failed:${table}`))
    const store = tx.objectStore(table)
    const req = store.put(row)
    req.onerror = () => reject(req.error ?? new Error(`put-failed:${table}`))
  })
}

const probe = (withData: boolean): SyncProbeTransport => {
  const rows: SyncProbeRow[] = withData ? [{ tableName: 'workouts', deleted: false }] : []
  return { probe: async () => rows }
}
const serverRow = (seed: number): SyncPullRow => {
  const key = uidFor(seed, 'srv')
  return {
    table_name: 'workouts',
    record_key: key,
    uid: key,
    data: {
      uid: key, startedAt: '2024-12-01T08:00:00.000Z', finishedAt: null, routineId: null,
      routineDayId: null, localDate: '2024-12-01', notes: 'servidor',
      updatedAt: '2024-12-01T08:00:00.000Z',
    },
    deleted: false,
    deleted_at: null,
    client_updated_at: '2024-12-01T08:00:00.000Z',
    server_updated_at: '2024-12-01T08:00:00.000Z',
    revision: 1,
  } as SyncPullRow
}
const pullTransport = (rows: SyncPullRow[]): SyncPullTransport => ({
  pull: async (cursors, options) => {
    const filtered = rows
      .filter((row) => Number(row.revision ?? 0) > (cursors[row.table_name] ?? 0))
      .sort((a, b) => Number(a.revision) - Number(b.revision))
    return filtered.slice(0, options.limit)
  },
})
const pushTransport = (): SyncPushTransport => ({
  push: async (rows) => ({
    results: rows.map((_row, index) => ({ index: index + 1, status: 'applied' as const })),
  }),
})

const makeDeps = (
  userId: string,
  db: GymLabDB,
  store: ReturnType<typeof storage>,
  overrides: Partial<LegacyLinkEngineDeps> = {},
): LegacyLinkEngineDeps => ({
  accountId: userId,
  db,
  storage: store,
  now: () => new Date(),
  getSession: async () => SESSION(userId),
  isSessionValid: () => true,
  accountsEnabled: () => true,
  isActiveWorkout: () => false,
  isReadOnly: () => false,
  isResetInProgress: () => false,
  isRestoreInProgress: () => false,
  chunkSize: 50,
  yieldFn: async () => undefined,
  triggerUpload: () => undefined,
  ...overrides,
})

const readWorkouts = async (name: string): Promise<Set<string>> => {
  const raw = await readAnonDatabase(name)
  if (!raw) return new Set()
  return new Set((raw.tables.workouts ?? []).map((row) => String(row.uid)))
}

const readAccountUids = async (db: GymLabDB): Promise<string[]> => {
  const rows = (await db.table('workouts').toArray()) as Array<Record<string, unknown>>
  return rows.map((row) => String(row.uid))
}

const copyUids = async (userId: string): Promise<Set<string>> => {
  const backupDb = backupDbNameFor(userId)
  const meta = await latestLinkCopyMeta(backupDb)
  if (!meta) return new Set()
  const file = await loadRestoreCopyBackupFile(meta, backupDb)
  return new Set((file.tables.workouts ?? []).map((row) => String((row as { uid?: unknown }).uid)))
}

beforeAll(() => {
  setAccountsUiEnabledForTests(true)
})
afterAll(() => {
  setAccountsUiEnabledForTests(false)
})

afterEach(async () => {
  closeOpened()
  await deleteLegacyLinkJournalDatabase()
  for (const name of [...names]) {
    try {
      await Dexie.delete(name)
    } catch {
      // ya borrada
    }
  }
  names.clear()
  for (const name of [ANON_DB_NAME]) {
    try {
      await Dexie.delete(name)
    } catch {
      // ya borrada
    }
  }
})

describe('F150 U7 T4b · caos con semillas', () => {
  it(`${SEEDS} semillas: nada se pierde, duplica ni deja restos de un intento cancelado`, async () => {
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const rnd = mulberry(seed)
      const userId = `f1500000-0000-4000-8000-${seed.toString(16).padStart(12, '0')}`
      const store = storage()
      const w1 = uidFor(seed, 'w1')
      const w2 = uidFor(seed, 'w2')
      const ws1 = uidFor(seed, 'ws1')
      let anon = await openDb(ANON_DB_NAME)
      await rawPut(anon, 'workouts', [
        {
          id: 1, uid: w1, startedAt: OLD, finishedAt: null, routineId: null, routineDayId: null,
          localDate: '2025-01-01', notes: 'uno', updatedAt: OLD,
        },
      ])
      await rawPut(anon, 'workoutSets', [
        {
          id: 1, uid: ws1, workoutId: 1, exerciseId: 1, setNumber: 1, weightKg: 80,
          reps: 5, completed: true, createdAt: OLD, updatedAt: OLD,
        },
      ])
      await rawPut(anon, 'profile', [{ id: 1, uid: uidFor(seed, 'p'), displayName: 'Caos', weeklyGoal: 5, updatedAt: OLD }])
      let account = await openDb(dbNameFor(userId))
      await rawPut(account, 'profile', [
        { id: 1, uid: uidFor(seed, 'ap'), displayName: 'Atleta', weeklyGoal: 3, updatedAt: OLD },
      ])
      const serverHasData = rnd() < 0.5
      const serverRows = serverHasData ? [serverRow(seed)] : []
      const decision: LegacyLinkDecision = serverHasData ? (rnd() < 0.5 ? 'merge' : 'accountOnly') : 'save'
      const deps = (db: GymLabDB, extra: Partial<LegacyLinkEngineDeps> = {}) =>
        makeDeps(userId, db, store, {
          probeTransport: probe(serverHasData),
          pullTransport: pullTransport(serverRows),
          pushTransport: pushTransport(),
          ...extra,
        })
      await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
      let db = account
      // Sonda
      for (let i = 0; i < 6; i += 1) {
        const step = await runLegacyLinkStep(deps(db))
        if (!step || step.journal.phase !== 'probing' || step.journal.probe?.status === 'ok') break
      }
      const probed = await readLegacyLinkJournal(userId)
      expect(probed?.probe?.status, `seed ${seed}`).toBe('ok')

      let cancelledOnce = false
      const extraTracked = new Set<string>()
      let journal: LegacyLinkJournal | null = probed
      const maxIterations = 70
      for (let i = 0; i < maxIterations && journal; i += 1) {
        if (journal.phase === 'done' || journal.phase === 'cancelled') break
        // La primera subida la hace el programador (fuera de este caos): el vínculo
        // ya terminó cuando queda encolada.
        if (journal.phase === 'uploading' && journal.upload?.enqueuedAt !== undefined) break
        if (journal.phase === 'probing' || journal.phase === 'undecided') {
          if (!journal.decision) {
            const chosen = await chooseLegacyLink(deps(db), decision)
            expect(chosen.ok, `seed ${seed}`).toBe(true)
            journal = chosen.journal
            continue
          }
        }
        if (journal.phase === 'failed') {
          const roll = rnd()
          if (roll < 0.35 && !cancelledOnce) {
            // «Ahora no» + editar en el teléfono + nuevo intento
            cancelledOnce = true
            const cancelled = await cancelLegacyLink(deps(db))
            expect(cancelled?.phase, `seed ${seed}`).toBe('cancelled')
            await putRaw(anon, 'workouts', {
              id: 2, uid: w2, startedAt: OLD, finishedAt: null, routineId: null, routineDayId: null,
              localDate: '2025-01-02', notes: 'edicion', updatedAt: OLD,
            })
            extraTracked.add(w2)
            await ensureLegacyLinkJournal(userId, new Date())
            for (let k = 0; k < 8; k += 1) {
              const step = await runLegacyLinkStep(deps(db))
              journal = step?.journal ?? journal
              if (!journal || journal.phase !== 'probing' || journal.probe?.status === 'ok') break
            }
            const nextDecision = serverHasData ? 'merge' : 'save'
            const chosen = await chooseLegacyLink(deps(db), nextDecision)
            expect(chosen.ok, `seed ${seed}`).toBe(true)
            journal = chosen.journal
            continue
          }
          // Reintento (nuevo intento desde cero)
          await writeLegacyLinkJournal({
            ...journal,
            phase: journal.failedFrom === 'probing' ? 'probing' : 'copying',
            errorCode: undefined,
            failedFrom: undefined,
            attemptId: undefined,
          })
          const retried = await readLegacyLinkJournal(userId)
          journal = retried
          continue
        }
        // Inyecciones entre pasos (antes del punto sin retorno y en emptied)
        const roll = rnd()
        if (roll < 0.12 && ['downloading', 'merging'].includes(journal.phase)) {
          // Otra descarga añade una fila a la cuenta
          const key = uidFor(seed, `dl${i}`)
          await putRaw(db, 'workouts', {
            id: 900 + i, uid: key, startedAt: OLD, finishedAt: null, routineId: null,
            routineDayId: null, localDate: '2025-04-01', notes: 'descarga', updatedAt: OLD,
          })
        } else if (roll < 0.22 && ['linked', 'emptied'].includes(journal.phase)) {
          // Otra pestaña añade un entreno a la anónima antes del vaciado
          const extraUid = uidFor(seed, `wx${i}`)
          await putRaw(anon, 'workouts', {
            id: 800 + i, uid: extraUid, startedAt: OLD, finishedAt: null, routineId: null,
            routineDayId: null, localDate: '2025-05-01', notes: 'otra pestaña', updatedAt: OLD,
          })
          extraTracked.add(extraUid)
        } else if (roll < 0.3 && ['copying', 'downloading', 'merging'].includes(journal.phase)) {
          // Fallo inyectado de un paso previo al punto sin retorno: copia o unión fallida
          if (journal.phase === 'copying') {
            const step = await runLegacyLinkStep(deps(db, { anonDbName: 'BaseQueNoExiste' }))
            journal = step?.journal ?? journal
          } else if (journal.phase === 'merging') {
            await putRaw(anon, 'sessionJournals', {
              id: 1, uid: uidFor(seed, 'jr'), workoutId: 99999, localDate: '2025-01-01',
              content: 'huérfano', updatedAt: OLD,
            })
            const step = await runLegacyLinkStep(deps(db))
            journal = step?.journal ?? journal
            await rawPut(anon, 'sessionJournals', [])
          }
          continue
        }
        // Cierre a mitad: cerrar y reabrir la base de la cuenta
        if (rnd() < 0.25) {
          closeOpened()
          db = await openDb(dbNameFor(userId))
          anon = await openDb(ANON_DB_NAME)
        }
        const step = await runLegacyLinkStep(deps(db))
        journal = step?.journal ?? journal
        // Invariante en cada instante: cada entreno rastreado está en anónima, cuenta o copia verificada.
        const inAnon = await readWorkouts(ANON_DB_NAME)
        const inAccount = new Set(await readAccountUids(db))
        const inCopy = await copyUids(userId)
        for (const tracked of [w1, ...extraTracked]) {
          const present = inAnon.has(tracked) || inAccount.has(tracked) || inCopy.has(tracked)
          expect(present, `seed ${seed} iter ${i}: ${tracked} perdido (phase=${journal?.phase})`).toBe(true)
        }
      }
      expect(['done', 'uploading'], `seed ${seed}: ${JSON.stringify(journal)}`).toContain(journal?.phase)
      const accountUids = await readAccountUids(db)
      // Sin duplicados
      expect(new Set(accountUids).size, `seed ${seed} duplicados`).toBe(accountUids.length)
      const inCopy = await copyUids(userId)
      if (decision === 'accountOnly' && !cancelledOnce) {
        // «Usar solo los de la cuenta»: las filas del teléfono no se unen; están en la copia.
        // (Las filas de otra descarga en la cuenta no son del teléfono.)
        expect(accountUids, `seed ${seed}`).toContain(uidFor(seed, 'srv'))
        expect(accountUids, `seed ${seed}: fila del teléfono en la cuenta`).not.toContain(w1)
        expect(accountUids, `seed ${seed}: edición cancelada en la cuenta`).not.toContain(w2)
        expect(inCopy.has(w1), `seed ${seed}: copia sin el teléfono`).toBe(true)
      } else {
        for (const tracked of [w1, ...extraTracked]) {
          expect(accountUids, `seed ${seed}: falta ${tracked}`).toContain(tracked)
        }
        for (const row of serverRows) {
          expect(accountUids, `seed ${seed}: falta servidor`).toContain(String(row.uid))
        }
      }
      // Al final la anónima queda vacía y no queda plan de subida colgado
      expect((await readWorkouts(ANON_DB_NAME)).size, `seed ${seed}: anónima con datos`).toBe(0)
      expect(await readLegacyLinkUploadPlan(db), `seed ${seed}: plan colgado`).toBeNull()
      closeOpened()
    }
  }, 55_000)
})
