// Propósito: F150 U7 T4b (S14, L9) — un solo punto sin retorno: unión + comprobación + plan en una transacción (si falla se deshace entera), cada intento con su id descarta plan/recuentos/copia anteriores, la marca no decide la puerta (el diario es la autoridad), el vaciado re-une lo que aparezca y el programador no toca la cuenta antes del punto sin retorno.
// Cubre: F150 U7 T4b (S5–S9, S12, S14, L9, A1) · Ejecutar: npx vitest run tests/unit/data/cuenta/legacyLinkSinglePoint.test.ts
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import Dexie from 'dexie'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor, ANON_DB_NAME } from '@/domain/accountDb'
import type { AuthSession } from '@/domain/auth'
import type { LegacyLinkJournal, SyncProbeRow, SyncProbeTransport } from '@/domain/legacyLink'
import type { SyncPushRow, SyncPushTransport } from '@/domain/sync'
import type { SyncPullRow, SyncPullTransport } from '@/domain/syncPull'
import {
  chooseLegacyLink,
  cancelLegacyLink,
  ensureLegacyLinkJournal,
  runLegacyLinkStep,
  runLegacyLinkUntilSettled,
  type LegacyLinkEngineDeps,
} from '@/data/legacyLink/engine'
import { readLegacyLinkJournal, writeLegacyLinkJournal, deleteLegacyLinkJournalDatabase } from '@/data/legacyLink/journal'
import { readAnonCounts } from '@/data/legacyLink/anonDb'
import { readLegacyLinkUploadPlan, writeBootstrapProgress, readBootstrapProgress, LEGACY_LINK_PLAN_ROW } from '@/data/legacyLink/firstUpload'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import { createBootGateResolver } from '@/data/bootGate'
import { LEGACY_LINKED_STORAGE_KEY } from '@/data/bootGateLinked'
import { metaRepo } from '@/data/repositories/dexie/metaRepo'
import { db as activeDb } from '@/data/repositories/dexie/db'
import { META_KEYS } from '@/domain/metaKeys'
import { emptySnapshot } from '@/domain/accountCohort'

const opened: GymLabDB[] = []
const names = new Set<string>()
const accountId = (): string => randomUUID()
const SESSION = (userId: string): AuthSession => ({
  userId,
  email: 'link@ejemplo.test',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email',
})

const storage = (opts: { failKeys?: string[] } = {}) => {
  const map = new Map<string, string>()
  const failKeys = new Set(opts.failKeys ?? [])
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failKeys.has(key)) {
        const error = new Error('QuotaExceededError')
        error.name = 'QuotaExceededError'
        throw error
      }
      map.set(key, value)
    },
    removeItem: (key: string) => void map.delete(key),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  }
}
type Store = ReturnType<typeof storage>

const openDb = async (name: string): Promise<GymLabDB> => {
  names.add(name)
  const db = createDb(name)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  opened.push(db)
  return db
}
const openAccount = async (userId: string): Promise<GymLabDB> => openDb(dbNameFor(userId))
const openAnon = async (): Promise<GymLabDB> => openDb(ANON_DB_NAME)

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
    tx.onerror = () => reject(tx.error)
    tx.objectStore(table).put(row)
  })
}

const uid = (label: string): string => {
  const hex = Buffer.from(label).toString('hex').padStart(12, '0').slice(-12)
  return `0190a000-0000-7000-8000-${hex}`.slice(0, 36)
}
const W1 = uid('w1')
const WNEW = uid('wnew')
const WS1 = uid('ws1')
const R1 = uid('r1')
const D1 = uid('d1')
const IT1 = uid('i1')
const P1 = uid('p1')
const OLD = '2025-01-01T08:00:00.000Z'
const NEWTIME = '2025-02-01T08:00:00.000Z'

const seedAnon = async (extraWorkout?: { id: number; uid: string }): Promise<GymLabDB> => {
  const anon = await openAnon()
  const workouts: Record<string, unknown>[] = [
    {
      id: 1, uid: W1, startedAt: OLD, finishedAt: null, routineId: null, routineDayId: null,
      localDate: '2025-01-01', notes: 'primero', updatedAt: OLD,
    },
  ]
  if (extraWorkout) {
    workouts.push({
      id: extraWorkout.id, uid: extraWorkout.uid, startedAt: NEWTIME, finishedAt: null,
      routineId: null, routineDayId: null, localDate: '2025-02-01', notes: 'nuevo', updatedAt: NEWTIME,
    })
  }
  await rawPut(anon, 'workouts', workouts)
  await rawPut(anon, 'workoutSets', [
    {
      id: 1, uid: WS1, workoutId: 1, exerciseId: 1, setNumber: 1, weightKg: 100,
      reps: 5, completed: true, createdAt: OLD, updatedAt: OLD,
    },
  ])
  await rawPut(anon, 'routines', [
    {
      id: 1, uid: uid('seed-r'), slug: 'seed', title: 'Seed', objective: 'hipertrofia',
      level: 'principiante', description: '', daysCount: 1, isCustom: false, updatedAt: OLD,
    },
    {
      id: 10001, uid: R1, slug: 'propia', title: 'Propia', objective: 'hipertrofia',
      level: 'principiante', description: '', daysCount: 1, isCustom: true, updatedAt: OLD,
    },
  ])
  await rawPut(anon, 'routineDays', [
    { id: 1, uid: uid('seed-d'), routineId: 1, dayIndex: 1, name: 'Día 1', updatedAt: OLD },
    { id: 10001, uid: D1, routineId: 10001, dayIndex: 1, name: 'Día propio', updatedAt: OLD },
  ])
  await rawPut(anon, 'routineItems', [
    {
      id: 10001, uid: IT1, routineDayId: 10001, exerciseId: 1, targetSets: 3,
      targetReps: '8-12', restSec: 90, order: 1, updatedAt: OLD,
    },
  ])
  await rawPut(anon, 'profile', [
    { id: 1, uid: P1, displayName: 'Yves', weeklyGoal: 5, updatedAt: '2024-01-01T00:00:00.000Z' },
  ])
  await rawPut(anon, 'meta', [
    { key: 'profileName', value: '"Yves"', updatedAt: OLD },
    { key: 'avatarUri', value: 'data:image/png;base64,AVATAR', updatedAt: OLD },
    { key: 'seedVersion', value: '34' },
  ])
  return anon
}

const probeRows = (tables: string[]): SyncProbeRow[] =>
  tables.map((tableName) => ({ tableName, deleted: false }))
const fakeProbe = (rows: SyncProbeRow[] | (() => Promise<SyncProbeRow[]>)): SyncProbeTransport => ({
  probe: async () => (typeof rows === 'function' ? rows() : rows),
})

const fakePushTransport = () => {
  const pushed: SyncPushRow[] = []
  const transport: SyncPushTransport = {
    push: async (rows) => {
      pushed.push(...rows)
      return { results: rows.map((_row, index) => ({ index: index + 1, status: 'applied' as const })) }
    },
  }
  return { transport, pushed }
}

const fakePullTransport = (rows: SyncPullRow[]): SyncPullTransport => ({
  pull: async (cursors, options) => {
    const filtered = rows
      .filter((row) => Number(row.revision ?? 0) > (cursors[row.table_name] ?? 0))
      .sort((a, b) => Number(a.revision) - Number(b.revision))
    return filtered.slice(0, options.limit)
  },
})

const serverRow = (label: string): SyncPullRow => {
  const key = uid(label)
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

const makeDeps = (
  userId: string,
  db: GymLabDB,
  store: Store,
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
  chunkSize: 3,
  yieldFn: async () => undefined,
  ...overrides,
})

const pushAll = async (userId: string, db: GymLabDB, transport: SyncPushTransport): Promise<void> => {
  const session = SESSION(userId)
  for (let i = 0; i < 8; i += 1) {
    const push = createPushEngine({
      db,
      accountId: userId,
      transport,
      getSession: async () => session,
      isSessionValid: () => true,
      accountsEnabled: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
    })
    const result = await push.push()
    if (result.status === 'done' && result.remaining === 0) return
    if (result.status !== 'done') throw new Error('push status ' + result.status)
  }
}

const readAccountWorkouts = async (db: GymLabDB): Promise<Array<Record<string, unknown>>> =>
  (await db.table('workouts').toArray()) as Array<Record<string, unknown>>

const finishUpload = async (
  userId: string,
  account: GymLabDB,
  deps: LegacyLinkEngineDeps,
  push: SyncPushTransport,
): Promise<LegacyLinkJournal | null> => {
  let journal = await runLegacyLinkUntilSettled(deps)
  for (let i = 0; i < 4 && journal && journal.phase === 'uploading'; i += 1) {
    await pushAll(userId, account, push)
    journal = await runLegacyLinkUntilSettled(deps)
  }
  return journal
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

describe('F150 U7 T4b · (a) la marca falla con cuota, «Ahora no», entreno nuevo y nuevo intento', () => {
  it('la marca no decide el vínculo: el diario manda y el enlace termina; un plan viejo se descarta', async () => {
    const userId = accountId()
    const failingStore = storage({ failKeys: [LEGACY_LINKED_STORAGE_KEY] })
    await seedAnon()
    let account = await openAccount(userId)
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    const probe = fakeProbe([])
    const signOut = vi.fn(async () => undefined)
    let deps = makeDeps(userId, account, failingStore, { probeTransport: probe, signOut })
    await runLegacyLinkUntilSettled(deps)
    expect((await chooseLegacyLink(deps, 'save')).ok).toBe(true)
    let journal = await runLegacyLinkUntilSettled(deps)
    expect(journal?.phase).not.toBe('failed')
    expect(journal?.errorCode).toBeUndefined()
    expect(['linked', 'emptied', 'uploading', 'done']).toContain(journal?.phase)
    // Tras el punto sin retorno «Ahora no» no cancela ni cierra la sesión.
    const cancelled = await cancelLegacyLink(deps)
    expect(cancelled?.phase).not.toBe('cancelled')
    expect(signOut).not.toHaveBeenCalled()

    // Intento nuevo (otro día, tras un fallo de la versión anterior al marcar y con plan viejo):
    // el entreno nuevo llega a la cuenta y a la subida.
    await writeLegacyLinkJournal({
      accountId: userId,
      phase: 'failed',
      decision: 'save',
      failedFrom: 'linked',
      errorCode: 'server',
      createdAt: OLD,
      updatedAt: OLD,
    })
    expect(await readLegacyLinkJournal(userId)).toBeNull()
    await seedAnon({ id: 2, uid: WNEW })
    await rawPut(account, 'syncState', [])
    await putRaw(account, 'syncState', {
      key: LEGACY_LINK_PLAN_ROW,
      legacyLinkUploadPlan: { attemptId: 'intento-viejo', changes: [], expectedCounts: {}, written: 0, deleted: 0 },
    })
    const store = storage()
    await ensureLegacyLinkJournal(userId, new Date())
    const push = fakePushTransport()
    deps = makeDeps(userId, account, store, { probeTransport: probe, pushTransport: push.transport })
    await runLegacyLinkUntilSettled(deps)
    expect((await chooseLegacyLink(deps, 'save')).ok).toBe(true)
    journal = await finishUpload(userId, account, deps, push.transport)
    expect(journal?.phase, JSON.stringify(journal)).toBe('done')
    const uids = (await readAccountWorkouts(account)).map((row) => row.uid)
    expect(uids).toEqual(expect.arrayContaining([W1, WNEW]))
    const polls = (await readAnonCounts()).hasData
    expect(polls).toBe(false)
  }, 30_000)
})

describe('F150 U7 T4b · (b) fallo en la comprobación, transacción entera deshecha y nuevo intento', () => {
  it('si las relaciones no cuadran no se escribe nada en la cuenta; «Ahora no» + entreno nuevo + guardar lo sube', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const anon = await openAnon()
    // Fila huérfana que el plan escribe pero la comprobación de relaciones rechaza.
    await putRaw(anon, 'sessionJournals', {
      id: 1, uid: uid('jr1'), workoutId: 999, localDate: '2025-01-01', content: 'x', updatedAt: OLD,
    })
    let account = await openAccount(userId)
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    const probe = fakeProbe([])
    const deps = makeDeps(userId, account, store, { probeTransport: probe })
    await runLegacyLinkUntilSettled(deps)
    expect((await chooseLegacyLink(deps, 'save')).ok).toBe(true)
    const failed = await runLegacyLinkUntilSettled(deps)
    expect(failed?.phase).toBe('failed')
    expect(failed?.errorCode).toBe('merge_failed')
    expect(failed?.failedFrom).toBe('merging')
    // Nada escrito en la cuenta y ningún plan de subida persistido: la transacción se deshizo entera.
    expect(await account.table('workouts').count()).toBe(0)
    expect(await account.table('workoutSets').count()).toBe(0)
    expect(await account.table('meta').get('avatarUri')).toBeUndefined()
    expect(await account.table('sessionJournals').count()).toBe(0)
    expect(await readLegacyLinkUploadPlan(account)).toBeNull()

    // «Ahora no» + corregir el teléfono + nuevo entreno + nuevo inicio de sesión y guardar.
    const cancelled = await cancelLegacyLink(deps)
    expect(cancelled?.phase).toBe('cancelled')
    await rawPut(anon, 'sessionJournals', [])
    await putRaw(anon, 'workouts', {
      id: 2, uid: WNEW, startedAt: NEWTIME, finishedAt: null, routineId: null, routineDayId: null,
      localDate: '2025-02-01', notes: 'nuevo', updatedAt: NEWTIME,
    })
    await ensureLegacyLinkJournal(userId, new Date())
    const push = fakePushTransport()
    const freshDeps = makeDeps(userId, account, store, { probeTransport: probe, pushTransport: push.transport })
    await runLegacyLinkUntilSettled(freshDeps)
    expect((await chooseLegacyLink(freshDeps, 'save')).ok).toBe(true)
    const journal = await finishUpload(userId, account, freshDeps, push.transport)
    expect(journal?.phase, JSON.stringify(journal)).toBe('done')
    expect((await readAccountWorkouts(account)).map((r) => r.uid)).toContain(WNEW)
    expect(push.pushed.some((row) => row.table === 'workouts' && row.record_key === WNEW)).toBe(true)
  }, 30_000)
})

describe('F150 U7 T4b · (c) otra descarga añade filas a la cuenta entre la unión y la comprobación', () => {
  it('nunca deja a la persona en un verify_failed permanente', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const account = await openAccount(userId)
    const serverRows: SyncPullRow[] = [serverRow('srv1')]
    const probe = fakeProbe(probeRows(['workouts']))
    const pull = fakePullTransport(serverRows)
    const push = fakePushTransport()
    const deps = makeDeps(userId, account, store, {
      probeTransport: probe,
      pullTransport: pull,
      pushTransport: push.transport,
    })
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    await runLegacyLinkUntilSettled(deps)
    expect((await chooseLegacyLink(deps, 'merge')).ok).toBe(true)
    let journal: LegacyLinkJournal | null = null
    for (let i = 0; i < 24; i += 1) {
      const step = await runLegacyLinkStep(deps)
      if (!step) break
      journal = step.journal
      const phase: string = journal.phase
      if (phase === 'linked' || phase === 'uploading' || phase === 'done') break
      if (step.settled && phase !== 'linked' && phase !== 'emptied') break
    }
    expect(journal?.phase, JSON.stringify(journal)).toBe('linked')
    // Otra descarga/pestaña añade una fila nueva a la cuenta entre unir y vaciar.
    await putRaw(account, 'workouts', {
      id: 500, uid: uid('other'), startedAt: '2025-03-01T08:00:00.000Z', finishedAt: null,
      routineId: null, routineDayId: null, localDate: '2025-03-01', notes: 'otra pestaña',
      updatedAt: '2025-03-01T08:00:00.000Z',
    })
    const finished = await finishUpload(userId, account, deps, push.transport)
    expect(finished?.phase, JSON.stringify(finished)).toBe('done')
    expect(finished?.errorCode).not.toBe('verify_failed')
    const rows = await readAccountWorkouts(account)
    expect(rows.length).toBe(3)
    expect((await readAnonCounts()).hasData).toBe(false)
  }, 30_000)
})

describe('F150 U7 T4b · (d) tras una unión fallida, «Usar solo los de la cuenta» no deja filas del teléfono', () => {
  it('descarta el plan del intento fallido y no une nada', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const anon = await openAnon()
    await putRaw(anon, 'sessionJournals', {
      id: 1, uid: uid('jr1'), workoutId: 999, localDate: '2025-01-01', content: 'x', updatedAt: OLD,
    })
    const account = await openAccount(userId)
    const serverRows: SyncPullRow[] = [serverRow('srv1')]
    const probe = fakeProbe(probeRows(['workouts']))
    const pull = fakePullTransport(serverRows)
    const deps = makeDeps(userId, account, store, { probeTransport: probe, pullTransport: pull })
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    await runLegacyLinkUntilSettled(deps)
    expect((await chooseLegacyLink(deps, 'merge')).ok).toBe(true)
    const failed = await runLegacyLinkUntilSettled(deps)
    expect(failed?.phase).toBe('failed')
    expect(failed?.errorCode).toBe('merge_failed')
    const cancelled = await cancelLegacyLink(deps)
    expect(cancelled?.phase).toBe('cancelled')
    await ensureLegacyLinkJournal(userId, new Date())
    const deps2 = makeDeps(userId, account, store, { probeTransport: probe, pullTransport: pull })
    await runLegacyLinkUntilSettled(deps2)
    expect((await chooseLegacyLink(deps2, 'accountOnly')).ok).toBe(true)
    let journal = await runLegacyLinkUntilSettled(deps2)
    for (let i = 0; i < 24 && journal && journal.phase !== 'done'; i += 1) {
      journal = (await runLegacyLinkStep(deps2))?.journal ?? journal
      if (journal.phase === 'done' || journal.phase === 'failed') break
    }
    expect(journal?.phase, JSON.stringify(journal)).toBe('done')
    const rows = await readAccountWorkouts(account)
    expect(rows.map((r) => r.uid)).toEqual([uid('srv1')])
    expect(await account.table('workoutSets').count()).toBe(0)
    const profile = (await account.table('profile').get(1)) as { displayName?: string } | undefined
    expect(profile?.displayName).not.toBe('Yves')
    expect((await readAnonCounts()).hasData).toBe(false)
  }, 30_000)
})

describe('F150 U7 T4b · (e) fila añadida a la anónima tras la unión y antes del vaciado', () => {
  it('se une antes de vaciar y queda también en la subida', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const account = await openAccount(userId)
    const probe = fakeProbe([])
    const push = fakePushTransport()
    const deps = makeDeps(userId, account, store, { probeTransport: probe, pushTransport: push.transport })
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    await runLegacyLinkUntilSettled(deps)
    expect((await chooseLegacyLink(deps, 'save')).ok).toBe(true)
    let journal: LegacyLinkJournal | null = null
    for (let i = 0; i < 24; i += 1) {
      const step = await runLegacyLinkStep(deps)
      if (!step) break
      journal = step.journal
      const phase: string = journal.phase
      if (phase === 'linked') break
      if (step.settled) break
    }
    expect(journal?.phase, JSON.stringify(journal)).toBe('linked')
    // Otra pestaña / paso en segundo plano escribe un entreno nuevo en la anónima.
    const anon = await openAnon()
    await putRaw(anon, 'workouts', {
      id: 77, uid: WNEW, startedAt: NEWTIME, finishedAt: null, routineId: null, routineDayId: null,
      localDate: '2025-02-01', notes: 'de otra pestaña', updatedAt: NEWTIME,
    })
    await putRaw(anon, 'workoutSets', {
      id: 78, uid: uid('wsnew'), workoutId: 77, exerciseId: 1, setNumber: 1, weightKg: 60,
      reps: 8, completed: true, createdAt: NEWTIME, updatedAt: NEWTIME,
    })
    journal = await finishUpload(userId, account, deps, push.transport)
    expect(journal?.phase, JSON.stringify(journal)).toBe('done')
    const rows = await readAccountWorkouts(account)
    expect(rows.map((r) => r.uid)).toEqual(expect.arrayContaining([W1, WNEW]))
    expect(push.pushed.some((row) => row.table === 'workouts' && row.record_key === WNEW)).toBe(true)
    expect((await readAnonCounts()).hasData).toBe(false)
  }, 30_000)
})

describe('F150 U7 T4b · puerta de arranque y programador', () => {
  it('sin marca en localStorage, el diario en IndexedDB decide que el teléfono ya vinculó (S9)', async () => {
    const userId = accountId()
    await writeLegacyLinkJournal({
      accountId: userId,
      phase: 'done',
      decision: 'save',
      attemptId: 'a1',
      createdAt: OLD,
      updatedAt: OLD,
    })
    const resolver = createBootGateResolver({
      ensureDbOpen: async () => undefined,
      decideCohort: async () => ({ cohort: 'legacy', decidedAt: OLD, appVersion: '1' }),
      readSnapshot: async () => emptySnapshot(),
      hasActiveWorkout: () => false,
      resolveAppVersion: async () => '1',
      now: () => new Date(OLD),
      isLinkPending: async () => false,
    })
    const res = await resolver.resolve(false, true)
    expect(res.outcome).toBe('login-wall')
  })

  it('el programador no toca la base de la cuenta antes del punto sin retorno; la descarga del motor sí', async () => {
    const userId = accountId()
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({
      accountId: userId,
      phase: 'merging',
      decision: 'merge',
      attemptId: 'a1',
      createdAt: OLD,
      updatedAt: OLD,
    })
    const push = fakePushTransport()
    const pushEngine = createPushEngine({
      db: account,
      accountId: userId,
      transport: push.transport,
      getSession: async () => SESSION(userId),
      isSessionValid: () => true,
      accountsEnabled: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
    })
    const result = await pushEngine.push()
    expect(result.status).toBe('deferred')
    expect(result.reason).toBe('legacy_link')
    expect(push.pushed).toHaveLength(0)

    const pull = createPullEngine({
      db: account,
      accountId: userId,
      transport: fakePullTransport([]),
      getSession: async () => SESSION(userId),
      isSessionValid: () => true,
      accountsEnabled: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      legacyLinkOwnDownload: true,
    })
    const pulled = await pull.pull()
    expect(pulled.status).toBe('done')
  })
})

describe('F150 U7 T4b · A1 escrituras solapadas de meta', () => {
  it('la última llamada gana en set y setJson, con cuentas encendidas y apagadas', async () => {
    if (!activeDb.isOpen()) await activeDb.open()
    for (const accounts of [true, false]) {
      setAccountsUiEnabledForTests(accounts)
      await Promise.all([
        metaRepo.set(META_KEYS.stepsGoal, '1000'),
        metaRepo.set(META_KEYS.stepsGoal, '2000'),
        metaRepo.set(META_KEYS.stepsGoal, '3000'),
      ])
      expect((await metaRepo.get(META_KEYS.stepsGoal))?.value).toBe('3000')
      await Promise.all([
        metaRepo.setJson(META_KEYS.settings, { language: 'es', a: 1 }),
        metaRepo.setJson(META_KEYS.settings, { language: 'en', a: 2 }),
        metaRepo.setJson(META_KEYS.settings, { language: 'es', a: 3 }),
      ])
      expect(await metaRepo.getJson(META_KEYS.settings, null)).toEqual({ language: 'es', a: 3 })
    }
  })
})

describe('F150 U7 T4b · memoria', () => {
  it('la transacción con 10.000 series y 20 fotos no agota el tiempo', async () => {
    const userId = accountId()
    const store = storage()
    const anon = await openAnon()
    const sets = Array.from({ length: 10_000 }, (_v, i) => ({
      id: 20_000 + i,
      uid: uid(`s${String(i).padStart(8, '0')}`),
      workoutId: 1,
      exerciseId: 1,
      setNumber: (i % 5) + 1,
      weightKg: 50,
      reps: 8,
      completed: true,
      createdAt: OLD,
      updatedAt: OLD,
    }))
    const photos = Array.from({ length: 20 }, (_v, i) => ({
      id: i + 1,
      localDate: `2025-01-${String(i + 1).padStart(2, '0')}`,
      createdAt: OLD,
      frontUri: `data:image/png;base64,${'A'.repeat(4000)}`,
    }))
    await rawPut(anon, 'workouts', [
      {
        id: 1, uid: W1, startedAt: OLD, finishedAt: null, routineId: null, routineDayId: null,
        localDate: '2025-01-01', notes: 'grande', updatedAt: OLD,
      },
    ])
    await rawPut(anon, 'workoutSets', sets)
    await rawPut(anon, 'progressPhotos', photos)
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    const push = fakePushTransport()
    const deps = makeDeps(userId, account, store, {
      probeTransport: fakeProbe([]),
      pushTransport: push.transport,
      chunkSize: 500,
    })
    await runLegacyLinkUntilSettled(deps)
    expect((await chooseLegacyLink(deps, 'save')).ok).toBe(true)
    let journal = await runLegacyLinkUntilSettled(deps)
    expect(journal?.phase, JSON.stringify(journal)).toBe('uploading')
    // La subida en sí (10.000 entradas) la prueba el programador; aquí se cierra el
    // contador para que el vínculo termine y se comprueba la base y el vaciado.
    const progress = await readBootstrapProgress(account)
    expect(progress?.total).toBeGreaterThanOrEqual(10_000)
    await writeBootstrapProgress(account, { ...progress!, uploaded: progress!.total })
    journal = await runLegacyLinkUntilSettled(deps)
    expect(journal?.phase, JSON.stringify(journal)).toBe('done')
    expect(await account.table('workoutSets').count()).toBe(10_000)
    expect(await account.table('progressPhotos').count()).toBe(20)
    expect((await readAnonCounts()).hasData).toBe(false)
  }, 60_000)
})

describe('F150 U7 T4b · compatibilidad con diarios de la versión anterior', () => {
  it('un diario antiguo en verifying sin nada liberado se acepta como intento nuevo; uno posterior a `linked` no', async () => {
    const oldVerifying = {
      accountId: accountId(),
      phase: 'verifying',
      decision: 'save',
      createdAt: OLD,
      updatedAt: OLD,
      safetyCopy: { verifiedAt: OLD, tables: { workouts: 1 }, browserStorageKeys: [] },
      merge: { written: 1, deleted: 0, expectedCounts: { workouts: 1 } },
      verify: { ok: true, checkedAt: OLD, counts: { workouts: 1 } },
    }
    await writeLegacyLinkJournal(oldVerifying as unknown as LegacyLinkJournal)
    const read = await readLegacyLinkJournal(oldVerifying.accountId)
    expect(read).not.toBeNull()
    expect(read?.decision).toBe('save')
    expect(read?.phase).toBe('copying')
    expect(read?.safetyCopy).toBeUndefined()
    expect(read?.merge).toBeUndefined()
    expect(read?.attemptId).toBeUndefined()

    const oldUploading = { ...oldVerifying, accountId: accountId(), phase: 'uploading' }
    await writeLegacyLinkJournal(oldUploading as unknown as LegacyLinkJournal)
    expect(await readLegacyLinkJournal(oldUploading.accountId)).toBeNull()
  })
})
