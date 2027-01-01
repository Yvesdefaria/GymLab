// Propósito: F150 U7 T1 — motor del vínculo: sonda, copia comprobada, unión, marcado, vaciado y primera subida, con cierre/reapertura antes y después de cada paso, relojes raros, cancelación, segunda cuenta y re-login.
// Cubre: F150 U7 T1 (S1, S4–S12) · Ejecutar: npx vitest run tests/unit/data/cuenta/legacyLinkEngine.test.ts
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import Dexie from 'dexie'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor, backupDbNameFor, ANON_DB_NAME } from '@/domain/accountDb'
import type { AuthSession } from '@/domain/auth'
import type { LegacyLinkJournal, SyncProbeRow, SyncProbeTransport } from '@/domain/legacyLink'
import { SyncPushTransportError, type SyncPushRow, type SyncPushTransport } from '@/domain/sync'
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
import { restoreArchivedBrowserStorage } from '@/data/legacyLink/browserStorageMove'
import { readBootstrapProgress } from '@/data/legacyLink/firstUpload'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import { readInitialPullHold, isAchievementWritesHeld, releaseInitialPullHold } from '@/data/sync/initialPullHold'
import { applySessionWithLink } from '@/data/accountSessionLink'
import { createBootGateResolver } from '@/data/bootGate'
import { LEGACY_LINKED_STORAGE_KEY } from '@/data/bootGateLinked'
import { decideBootGate } from '@/domain/bootGate'
import { legacyWindowState } from '@/domain/legacyWindow'
import { legacyGraceState } from '@/domain/legacyWindowGrace'

const opened: GymLabDB[] = []
const names = new Set<string>()
const accountId = (): string => randomUUID()
const SESSION = (userId: string): AuthSession => ({
  userId,
  email: 'link@ejemplo.test',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email',
})

// length debe ser numérico y dinámico para listStorageKeys
const storage = () => {
  const map = new Map<string, string>()
  const store = {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
    items: () => [...map.entries()],
  }
  return store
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
  const hex = Buffer.from(label.padEnd(12, '0')).toString('hex').slice(0, 12)
  return `0190a000-0000-7000-8000-${hex}`.slice(0, 36)
}

const W1 = uid('w1')
const W2 = uid('w2')
const W3 = uid('w3')
const WS1 = uid('ws1')
const R1 = uid('r1')
const D1 = uid('d1')
const IT1 = uid('i1')
const P1 = uid('p1')
const S1 = uid('s1')
const OLD = '2025-01-01T08:00:00.000Z'
const FUTURE = '2999-01-01T00:00:00.000Z'

const seedAnon = async (): Promise<GymLabDB> => {
  const anon = await openAnon()
  await rawPut(anon, 'workouts', [
    {
      id: 1, uid: W1, startedAt: OLD, finishedAt: null, routineId: null, routineDayId: null,
      localDate: '2025-01-01', notes: 'primero', updatedAt: OLD,
    },
    {
      id: 2, uid: W2, startedAt: '2025-01-02T08:00:00.000Z', finishedAt: null,
      routineId: null, routineDayId: null, localDate: '2025-01-02', notes: 'sin updatedAt',
      createdAt: '2025-01-02T08:00:00.000Z',
    },
    {
      id: 3, uid: W3, startedAt: '2025-01-03T08:00:00.000Z', finishedAt: null,
      routineId: null, routineDayId: null, localDate: '2025-01-03', notes: 'futuro',
      updatedAt: FUTURE,
    },
  ])
  await rawPut(anon, 'workoutSets', [
    {
      id: 1, uid: WS1, workoutId: 1, exerciseId: 1, setNumber: 1, weightKg: 100,
      reps: 5, completed: true, createdAt: '2025-01-01T08:01:00.000Z', updatedAt: OLD,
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
    { key: 'stepsGoal', value: '10000', updatedAt: OLD },
    { key: 'settings', value: '{"language":"es"}', updatedAt: OLD },
    { key: 'avatarUri', value: 'data:image/png;base64,AVATAR', updatedAt: OLD },
    { key: 'theme', value: 'night' },
    { key: 'seedVersion', value: '34' },
  ])
  await rawPut(anon, 'bodyWeight', [
    { id: 1, uid: uid('bw1'), localDate: '2025-01-01', weightKg: 80, updatedAt: OLD },
  ])
  await rawPut(anon, 'progressPhotos', [
    { id: 1, localDate: '2025-01-01', createdAt: OLD, dataUrl: 'data:image/png;base64,FOTO' },
  ])
  await rawPut(anon, 'wearableDays', [
    { id: 1, localDate: '2025-01-01', steps: 8000, updatedAt: OLD },
  ])
  await rawPut(anon, 'achievementClaims', [
    {
      id: 1, uid: S1, achievementId: 'primer-entreno', claimKey: 'primer-entreno:once',
      cycleKey: 'once', earnedLocalDate: '2025-01-01', criteriaVersion: 'v1', updatedAt: OLD,
    },
  ])
  return anon
}

const seedAccountDefault = async (db: GymLabDB, nowIso: string): Promise<void> => {
  await rawPut(db, 'profile', [
    { id: 1, uid: uid('default-p'), displayName: 'Atleta', weeklyGoal: 3, updatedAt: nowIso },
  ])
}

const probeRows = (tables: string[]): SyncProbeRow[] =>
  tables.map((tableName) => ({ tableName, deleted: false }))

const fakeProbe = (rows: SyncProbeRow[] | (() => Promise<SyncProbeRow[]>)): SyncProbeTransport => ({
  probe: async () => (typeof rows === 'function' ? rows() : rows),
})

const fakePushTransport = () => {
  const pushed: SyncPushRow[] = []
  const transport: SyncPushTransport = {
    push: async (rows: SyncPushRow[]) => {
      pushed.push(...rows)
      return {
        results: rows.map((_row, index) => ({ index: index + 1, status: 'applied' as const })),
      }
    },
  }
  return { transport, pushed }
}

const fakePullTransport = (rows: SyncPullRow[]): SyncPullTransport => ({
  pull: async (cursors, options) => {
    const limit = options.limit
    const rev = (row: SyncPullRow): number => Number(row.revision ?? 0)
    const filtered = rows
      .filter((row) => rev(row) > (cursors[row.table_name] ?? 0))
      .sort((a, b) => rev(a) - rev(b))
    return filtered.slice(0, limit)
  },
})

const makeDeps = (
  userId: string,
  db: GymLabDB,
  store: ReturnType<typeof storage>,
  overrides: Partial<LegacyLinkEngineDeps> = {},
): LegacyLinkEngineDeps => {
  const session = SESSION(userId)
  return {
    accountId: userId,
    db,
    storage: store,
    now: () => new Date(),
    getSession: async () => session,
    isSessionValid: () => true,
    accountsEnabled: () => true,
    isActiveWorkout: () => false,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    chunkSize: 2,
    yieldFn: async () => undefined,
    ...overrides,
  }
}

const pushAll = async (
  userId: string,
  db: GymLabDB,
  transport: SyncPushTransport,
): Promise<void> => {
  const session = SESSION(userId)
  for (let i = 0; i < 6; i += 1) {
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
      // bloqueada o inexistente
    }
  }
  names.clear()
  for (const name of [ANON_DB_NAME, dbNameFor(accountId())]) {
    try {
      await Dexie.delete(name)
    } catch {
      // ya borrada
    }
  }
})

const cleanupAccount = async (userId: string): Promise<void> => {
  closeOpened()
  for (const name of [dbNameFor(userId), backupDbNameFor(userId), ANON_DB_NAME]) {
    try {
      await Dexie.delete(name)
    } catch {
      // ya borrada
    }
  }
  await deleteLegacyLinkJournalDatabase()
}

describe('F150 U7 · cuenta vacía: guardar todo y primera subida', () => {
  it('sonda, copia comprobada, une, marca, vacía, sube y termina; sobrevive cierres antes y después de cada paso', async () => {
    const userId = accountId()
    let store = storage()
    await seedAnon()
    let account = await openAccount(userId)
    await seedAccountDefault(account, '2026-12-30T00:00:00.000Z')
    await writeLegacyLinkJournal({
      accountId: userId,
      phase: 'undecided',
      createdAt: '2026-12-30T00:00:00.000Z',
      updatedAt: '2026-12-30T00:00:00.000Z',
    })
    store.setItem('gymlab-goals', '{"goals":{"1":120}}')
    store.setItem('gymlab-equipment', '{"selected":["mancuernas"]}')
    store.setItem('gymlab.theme', 'night')
    const probe = fakeProbe([])
    const push = fakePushTransport()

    let seenPhases: string[] = []
    let journal: LegacyLinkJournal | null = null
    for (let guard = 0; guard < 30; guard += 1) {
      // Simula cerrar la app antes de cada paso y reabrir la base.
      closeOpened()
      account = await openAccount(userId)
      const deps = makeDeps(userId, account, store, { probeTransport: probe, pushTransport: push.transport })
      const before = await readLegacyLinkJournal(userId)
      if (before) seenPhases.push(before.phase)
      if (!before || before.phase === 'done' || before.phase === 'failed' || before.phase === 'cancelled') {
        journal = before
        break
      }
      if (before.phase === 'probing' && before.probe?.status === 'ok' && !before.decision) {
        const chosen = await chooseLegacyLink(deps, 'save')
        expect(chosen.ok).toBe(true)
        continue
      }
      if (before.phase === 'uploading' && before.upload?.enqueuedAt) {
        const result = await runLegacyLinkStep(deps)
        journal = result?.journal ?? before
        const progress = await readBootstrapProgress(account)
        if (progress && progress.uploaded < progress.total) {
          await pushAll(userId, account, push.transport)
          continue
        }
        continue
      }
      const result = await runLegacyLinkStep(deps)
      if (!result) break
      journal = result.journal
      if (result.journal.phase === 'uploading' && result.journal.upload?.enqueuedAt) {
        const progress = await readBootstrapProgress(account)
        if (progress && progress.total > 0) await pushAll(userId, account, push.transport)
      }
    }
    expect(journal?.phase, JSON.stringify(journal)).toBe('done')
    expect(seenPhases).toEqual(
      expect.arrayContaining(['undecided', 'probing', 'copying', 'merging', 'linked', 'emptied', 'uploading', 'done']),
    )

    closeOpened()
    account = await openAccount(userId)
    // Datos, relaciones, fotos, reloj, perfil y meta copiados; seed no.
    expect(await account.table('workouts').count()).toBe(3)
    expect(await account.table('workoutSets').count()).toBe(1)
    const set = (await account.table('workoutSets').toArray())[0] as Record<string, unknown>
    const workouts = (await account.table('workouts').toArray()) as Array<Record<string, unknown>>
    expect(workouts.some((w) => w.id === set.workoutId)).toBe(true)
    expect(await account.table('progressPhotos').count()).toBe(1)
    expect(await account.table('wearableDays').count()).toBe(1)
    expect((await account.table('profile').get(1))?.displayName).toBe('Yves')
    expect(await account.table('meta').get('avatarUri')).toMatchObject({ value: 'data:image/png;base64,AVATAR' })
    expect(await account.table('meta').get('stepsGoal')).toMatchObject({ value: '10000' })
    // Catálogo sembrado no copiado ni subido
    expect(await account.table('routines').count()).toBe(1)
    expect(await account.table('routineDays').count()).toBe(1)
    expect(await account.table('routineItems').count()).toBe(1)
    // Base anónima vacía y marca escrita
    expect(store.getItem(LEGACY_LINKED_STORAGE_KEY)).toBe('1')
    const anonAfter = await readAnonCounts()
    expect(anonAfter.hasData).toBe(false)
    // Claves de navegador movidas a la cuenta y quitadas del storage global
    expect(store.getItem('gymlab-goals')).toBeNull()
    expect(store.getItem('gymlab-equipment')).toBeNull()
    expect(store.getItem('gymlab.theme')).toBe('night')
    const storedGoals = await account.table('syncState').get('clientStorage:gymlab-goals')
    expect(storedGoals).toMatchObject({ clientStorageValue: '{"goals":{"1":120}}' })
    // Primera subida: todo lo sincronizable con su hora original
    const outbox = (await account.table('syncOutbox').toArray()) as Array<Record<string, unknown>>
    expect(outbox.length).toBeGreaterThan(0)
    expect(outbox.every((row) => row.bootstrap === true)).toBe(true)
    const w2Row = outbox.find((row) => row.tableName === 'workouts' && row.recordKey === W2)
    expect(w2Row?.clientUpdatedAt).toBe('2025-01-02T08:00:00.000Z')
    const w3Row = outbox.find((row) => row.tableName === 'workouts' && row.recordKey === W3)
    expect(w3Row?.clientUpdatedAt).toBe(FUTURE)
    const w1Row = outbox.find((row) => row.tableName === 'workouts' && row.recordKey === W1)
    expect(w1Row?.clientUpdatedAt).toBe(OLD)
    expect(outbox.some((row) => row.tableName === 'routines' && row.recordKey === uid('seed-r'))).toBe(false)
    expect(outbox.some((row) => row.tableName === 'progressPhotos')).toBe(false)
    expect(outbox.some((row) => row.tableName === 'meta' && row.recordKey === 'theme')).toBe(false)
    const progress = await readBootstrapProgress(account)
    expect(progress?.total).toBe(outbox.length)
    expect(progress?.uploaded).toBe(outbox.length)
    expect(push.pushed.length).toBe(outbox.length)
    expect((await account.table('syncState').get('state'))?.bootstrap).toMatchObject({ done: true })
    await cleanupAccount(userId)
  }, 30_000)

  it('editar mientras sube conserva la hora nueva y no baja el progreso de la fila ya encolada', async () => {
    const userId = accountId()
    const store = storage()
    const anon = await seedAnon()
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({
      accountId: userId,
      phase: 'undecided',
      createdAt: OLD,
      updatedAt: OLD,
    })
    const deps = makeDeps(userId, account, store, { probeTransport: fakeProbe([]) })
    await runLegacyLinkUntilSettled(deps)
    await chooseLegacyLink(deps, 'save')
    await runLegacyLinkUntilSettled(deps)
    expect((await readLegacyLinkJournal(userId))?.phase, JSON.stringify(await readLegacyLinkJournal(userId))).toBe('uploading')
    const before = (await account.table('syncOutbox').toArray()) as Array<Record<string, unknown>>
    const oldEntry = before.find((row) => row.tableName === 'workouts' && row.recordKey === W1)!
    expect(oldEntry.clientUpdatedAt).toBe(OLD)

    // Edición del usuario mientras la primera subida está pendiente (captura real).
    await account.table('workouts').update(1, { notes: 'editado mientras sube' })
    const afterEdit = (await account.table('syncOutbox').toArray()) as Array<Record<string, unknown>>
    const edited = afterEdit.find((row) => row.tableName === 'workouts' && row.recordKey === W1)
    expect(edited?.bootstrap).toBe(true)
    expect(String(edited?.clientUpdatedAt)).not.toBe(OLD)
    const rowNow = (await account.table('workouts').get(1)) as Record<string, unknown>
    expect(edited?.clientUpdatedAt).toBe(rowNow.updatedAt)

    const push = fakePushTransport()
    await pushAll(userId, account, push.transport)
    const pushedW1 = push.pushed.filter((row) => row.table === 'workouts' && row.data.uid === W1)
    expect(pushedW1.length).toBeGreaterThanOrEqual(1)
    expect(pushedW1[pushedW1.length - 1].client_updated_at).toBe(String(rowNow.updatedAt))

    const result = await runLegacyLinkStep(makeDeps(userId, account, store, { probeTransport: fakeProbe([]) }))
    expect(result?.journal.phase).toBe('done')
    void anon
    await cleanupAccount(userId)
  }, 20_000)
})

describe('F150 U7 · cuenta con datos: descarga, unión y solo lo escrito', () => {
  it('descarga todo, une sin duplicar, conserva horas y sube solo lo que escribió la unión', async () => {
    const userId = accountId()
    const store = storage()
    const serverUid = uid('srv1')
    const sharedUid = W1
    const serverRows: SyncPullRow[] = [
      {
        table_name: 'workouts',
        record_key: serverUid,
        uid: serverUid,
        data: {
          uid: serverUid,
          startedAt: '2024-12-01T08:00:00.000Z',
          finishedAt: null,
          routineId: null,
          routineDayId: null,
          localDate: '2024-12-01',
          notes: 'servidor',
          updatedAt: '2024-12-01T08:00:00.000Z',
        },
        deleted: false,
        deleted_at: null,
        client_updated_at: '2024-12-01T08:00:00.000Z',
        server_updated_at: '2024-12-01T08:00:00.000Z',
        revision: 1,
      },
      {
        table_name: 'workouts',
        record_key: sharedUid,
        uid: sharedUid,
        data: {
          uid: sharedUid,
          startedAt: OLD,
          finishedAt: null,
          routineId: null,
          routineDayId: null,
          localDate: '2025-01-01',
          notes: 'cuenta mas nueva',
          updatedAt: '2025-06-01T00:00:00.000Z',
        },
        deleted: false,
        deleted_at: null,
        client_updated_at: '2025-06-01T00:00:00.000Z',
        server_updated_at: '2025-06-01T00:00:00.000Z',
        revision: 2,
      },
      {
        table_name: 'bodyWeight',
        record_key: '2025-01-01',
        uid: uid('srv-bw'),
        data: {
          localDate: '2025-01-01',
          weightKg: 82,
          createdAt: '2025-01-01T07:00:00.000Z',
          updatedAt: '2025-07-01T00:00:00.000Z',
        },
        deleted: false,
        deleted_at: null,
        client_updated_at: '2025-07-01T00:00:00.000Z',
        server_updated_at: '2025-07-01T00:00:00.000Z',
        revision: 3,
      },
    ]
    await seedAnon()
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({
      accountId: userId,
      phase: 'undecided',
      createdAt: OLD,
      updatedAt: OLD,
    })
    const probe = fakeProbe(probeRows(['workouts', 'bodyWeight']))
    const pull = fakePullTransport(serverRows)
    const push = fakePushTransport()
    const make = (db: GymLabDB) =>
      makeDeps(userId, db, store, { probeTransport: probe, pullTransport: pull, pushTransport: push.transport })

    await runLegacyLinkUntilSettled(make(account))
    expect((await readLegacyLinkJournal(userId))?.phase).toBe('probing')
    const chosen = await chooseLegacyLink(make(account), 'merge')
    expect(chosen.ok).toBe(true)

    // Cerrar y reabrir en cada paso (kill antes/después de cada uno).
    let journal = await readLegacyLinkJournal(userId)
    for (let i = 0; i < 20 && journal && journal.phase !== 'done'; i += 1) {
      closeOpened()
      const db = await openAccount(userId)
      const deps = make(db)
      const before = await readLegacyLinkJournal(userId)
      if (before?.phase === 'downloading') {
        // Antes de terminar la descarga, la espera de logros está activa (S11).
        expect(await isAchievementWritesHeld(db)).toBe(true)
      }
      const result = await runLegacyLinkStep(deps)
      if (!result) break
      journal = result.journal
      if (journal.phase === 'uploading' && journal.upload?.enqueuedAt) {
        const progress = await readBootstrapProgress(db)
        if (progress && progress.uploaded < progress.total) {
          closeOpened()
          const db2 = await openAccount(userId)
          await pushAll(userId, db2, push.transport)
        }
      }
    }
    expect(journal?.phase).toBe('done')

    closeOpened()
    const finalDb = await openAccount(userId)
    const finalWorkouts = (await finalDb.table('workouts').toArray()) as Array<Record<string, unknown>>
    expect(finalWorkouts.length).toBe(4)
    const shared = finalWorkouts.find((w) => w.uid === sharedUid)
    expect(shared?.notes).toBe('cuenta mas nueva')
    const w2 = finalWorkouts.find((w) => w.uid === W2)
    expect(w2?.notes).toBe('sin updatedAt')
    const weights = (await finalDb.table('bodyWeight').toArray()) as Array<Record<string, unknown>>
    // Día 2025-01-01: gana la cuenta (más nueva); la fila del teléfono no duplica.
    expect(weights.filter((w) => w.localDate === '2025-01-01').length).toBe(1)
    expect(weights.find((w) => w.localDate === '2025-01-01')?.weightKg).toBe(82)
    // Fotos y reloj también pasan a la cuenta.
    expect(await finalDb.table('progressPhotos').count()).toBe(1)
    expect(await finalDb.table('wearableDays').count()).toBe(1)
    // Solo se sube lo que la unión escribió: W2/W3 nuevos, no la fila de la cuenta
    // que ganó ni la fila del servidor que no cambió.
    const outbox = (await finalDb.table('syncOutbox').toArray()) as Array<Record<string, unknown>>
    const upsertedKeys = new Set(outbox.map((row) => `${row.tableName}:${row.recordKey}`))
    expect(upsertedKeys.has(`workouts:${W2}`)).toBe(true)
    expect(upsertedKeys.has(`workouts:${W3}`)).toBe(true)
    expect(upsertedKeys.has(`workouts:${serverUid}`)).toBe(false)
    expect(upsertedKeys.has(`workouts:${sharedUid}`)).toBe(false)
    expect(upsertedKeys.has('bodyWeight:2025-01-01')).toBe(false)
    // La hora de la fila nueva se conserva
    expect(outbox.find((r) => r.recordKey === W3)?.clientUpdatedAt).toBe(FUTURE)
    expect(push.pushed.some((row) => row.table === 'workouts' && row.record_key === serverUid)).toBe(false)
    expect(push.pushed.some((row) => row.table === 'workouts' && row.record_key === W2)).toBe(true)
    await cleanupAccount(userId)
  }, 30_000)

  it('si la unión no se puede hacer sin pérdida no cambia nada del teléfono', async () => {
    const userId = accountId()
    const store = storage()
    const anon = await seedAnon()
    // Bloquear la unión: una serie de un entreno ausente en la fuente anónima.
    await putRaw(anon, 'workoutSets', {
      id: 99, uid: uid('orphan'), workoutId: 999, exerciseId: 1, setNumber: 1,
      weightKg: 50, reps: 5, completed: true, createdAt: OLD, updatedAt: OLD,
    })
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    const deps = makeDeps(userId, account, store, {
      probeTransport: fakeProbe([]),
      pullTransport: fakePullTransport([]),
    })
    await runLegacyLinkUntilSettled(deps)
    expect((await chooseLegacyLink(deps, 'save')).ok).toBe(true)
    const result = await runLegacyLinkUntilSettled(deps)
    expect(result?.phase).toBe('failed')
    expect(result?.errorCode).toBe('merge_failed')
    expect(store.getItem(LEGACY_LINKED_STORAGE_KEY)).toBeNull()
    const counts = await readAnonCounts()
    expect(counts.hasData).toBe(true)
    expect(await account.table('workouts').count()).toBe(0)
    expect(await account.table('syncOutbox').count()).toBe(0)
    await cleanupAccount(userId)
  }, 20_000)
})

describe('F150 U7 · copia de seguridad fallida', () => {
  it('si la copia no se puede guardar no se mueve nada y se explica', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({ accountId: userId, phase: 'probing', decision: 'save', createdAt: OLD, updatedAt: OLD, probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: OLD } })
    const deps = makeDeps(userId, account, store, {
      probeTransport: fakeProbe([]),
      anonDbName: 'BaseAnonimaQueNoExiste',
    })
    const result = await runLegacyLinkUntilSettled(deps)
    expect(result?.phase).toBe('failed')
    expect(result?.errorCode).toBe('copy_failed')
    expect(store.getItem(LEGACY_LINKED_STORAGE_KEY)).toBeNull()
    expect(await account.table('workouts').count()).toBe(0)
    expect((await readAnonCounts()).hasData).toBe(true)
    expect(await account.table('syncOutbox').count()).toBe(0)
    await cleanupAccount(userId)
  }, 20_000)
})

describe('F150 U7 · cancelar, reintentar, sonda y S1', () => {
  it('S1: con sesión y datos anónimos sin decidir la app sigue en la base anónima y no abre la de la cuenta', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const written: Array<string | null> = []
    const reload = vi.fn()
    const res = await applySessionWithLink(SESSION(userId), {
      currentAccountId: () => null,
      writeActiveAccountId: (id) => {
        if (id) written.push(id)
      },
      reload,
      storage: store,
      accountsEnabled: () => true,
    })
    expect(res).toBe('pending')
    expect(written).toEqual([])
    expect(reload).not.toHaveBeenCalled()
    expect(await Dexie.exists(dbNameFor(userId))).toBe(false)
    expect(await readAnonCounts().then((c) => c.hasData)).toBe(true)
    const journal = await readLegacyLinkJournal(userId)
    expect(journal?.phase).toBe('undecided')
    // Puerta de arranque en frío: app-link (no abre cuenta), con datos anónimos.
    const resolver = createBootGateResolver({
      ensureDbOpen: async () => undefined,
      decideCohort: async () => ({ cohort: 'legacy', decidedAt: OLD, appVersion: '1' }),
      readSnapshot: async () => {
        throw new Error('no se llama con sesión')
      },
      readLegacyLinked: () => false,
      hasActiveWorkout: () => false,
      resolveAppVersion: async () => '1',
      now: () => new Date(),
    })
    const gate = await resolver.resolve(true)
    expect(gate.outcome).toBe('app-link')
    expect(gate.linkPending).toBe(true)
    expect(decideBootGate({
      hasLocalSession: true,
      cohort: 'legacy',
      anonymousHasUserData: false,
      legacyLinked: false,
      linkPending: true,
    })).toBe('app-link')
    // Sin cuentas encendidas la puerta no cambia.
    expect(decideBootGate({
      hasLocalSession: true,
      cohort: 'legacy',
      anonymousHasUserData: false,
      legacyLinked: false,
    })).toBe('app-account')
    await cleanupAccount(userId)
  }, 15_000)

  it('sin datos de usuario (solo semilla y perfil por defecto) va directo a la cuenta como hoy', async () => {
    const userId = accountId()
    const store = storage()
    const anon = await openAnon()
    await rawPut(anon, 'routines', [
      { id: 1, uid: uid('seed-r'), slug: 'seed', title: 'Seed', objective: 'hipertrofia', level: 'principiante', description: '', daysCount: 1, isCustom: false, updatedAt: OLD },
    ])
    await rawPut(anon, 'profile', [
      { id: 1, uid: uid('def'), displayName: 'Atleta', weeklyGoal: 3, updatedAt: OLD },
    ])
    await rawPut(anon, 'meta', [{ key: 'seedVersion', value: '34' }])
    const written: Array<string | null> = []
    const reload = vi.fn()
    const res = await applySessionWithLink(SESSION(userId), {
      currentAccountId: () => null,
      writeActiveAccountId: (id) => void written.push(id),
      reload,
      storage: store,
      accountsEnabled: () => true,
    })
    expect(res).toBe('switched')
    expect(written).toEqual([userId])
    expect(reload).toHaveBeenCalledTimes(1)
    expect(await readLegacyLinkJournal(userId)).toBeNull()
    await cleanupAccount(userId)
  }, 15_000)

  it('sonda: distingue sin conexión, sesión vencida y error del servidor; sin conexión al decidir no empieza', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const account = await openAccount(userId)
    for (const [kind, expected] of [
      ['offline', 'offline'],
      ['needs_reauth', 'needs_reauth'],
      ['server', 'server'],
    ] as const) {
      await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
      const transport: SyncProbeTransport = {
        probe: async () => {
          if (kind === 'offline') throw new SyncPushTransportError('offline', 'offline')
          if (kind === 'needs_reauth') throw new SyncPushTransportError('unauthorized', 'unauthorized')
          throw new SyncPushTransportError('server', 'http_500')
        },
      }
      const deps = makeDeps(userId, account, store, { probeTransport: transport })
      const result = await runLegacyLinkUntilSettled(deps)
      expect(result?.phase).toBe('failed')
      expect(result?.failedFrom).toBe('probing')
      expect(result?.errorCode).toBe(expected)
      expect(await account.table('syncOutbox').count()).toBe(0)
      expect(await readAnonCounts().then((c) => c.hasData)).toBe(true)
    }
    // Sonda OK y luego sin conexión al decidir: no empieza.
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    const depsOk = makeDeps(userId, account, store, { probeTransport: fakeProbe([]) })
    await runLegacyLinkUntilSettled(depsOk)
    expect((await readLegacyLinkJournal(userId))?.probe?.status).toBe('ok')
    const offlineDeps = makeDeps(userId, account, store, {
      probeTransport: fakeProbe([]),
      isOnline: () => false,
    })
    const offlineChoose = await chooseLegacyLink(offlineDeps, 'save')
    expect(offlineChoose.ok).toBe(false)
    expect(offlineChoose.errorCode).toBe('offline_decision')
    const after = await readLegacyLinkJournal(userId)
    expect(after?.phase).toBe('probing')
    expect(after?.decision).toBeUndefined()
    await cleanupAccount(userId)
  }, 20_000)

  it('«Ahora no»: cancela la sesión, no toca datos y mantiene las reglas legacy de 90/7 días', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    const signOut = vi.fn(async () => undefined)
    const deps = makeDeps(userId, account, store, { probeTransport: fakeProbe([]), signOut })
    await runLegacyLinkUntilSettled(deps)
    expect((await readLegacyLinkJournal(userId))?.phase).toBe('probing')
    const cancelled = await cancelLegacyLink(deps)
    expect(cancelled?.phase).toBe('cancelled')
    expect(signOut).toHaveBeenCalledTimes(1)
    expect(store.getItem(LEGACY_LINKED_STORAGE_KEY)).toBeNull()
    expect((await readAnonCounts()).hasData).toBe(true)
    expect(await account.table('workouts').count()).toBe(0)
    // Al volver a entrar otro día se pregunta de nuevo (se reinicia el diario).
    const reset = await ensureLegacyLinkJournal(userId, new Date(OLD))
    expect(reset.phase).toBe('undecided')
    // Reglas legacy tras cancelar: sin sesión y con datos → app anónima; 90 días solo lectura; 7 de gracia.
    expect(
      decideBootGate({
        hasLocalSession: false,
        cohort: 'legacy',
        anonymousHasUserData: true,
        legacyLinked: false,
      }),
    ).toBe('app-anonymous')
    const window = legacyWindowState({
      cohort: 'legacy',
      cutoverLocalDate: '2026-09-01',
      todayLocalDate: '2026-12-05',
    })
    expect(window.phase).toBe('readOnly')
    expect(
      legacyGraceState({ window, firstFailureLocalDate: '2026-12-01', todayLocalDate: '2026-12-05' })
        ?.daysLeft,
    ).toBe(3)
    await cleanupAccount(userId)
  }, 20_000)

  it('segunda cuenta en el mismo teléfono no ve datos ni claves de la primera; volver a entrar no re-sube', async () => {
    const userA = accountId()
    const userB = accountId()
    const store = storage()
    await seedAnon()
    const accountA = await openAccount(userA)
    await writeLegacyLinkJournal({ accountId: userA, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    store.setItem('gymlab-goals', '{"goals":{"1":99}}')
    store.setItem('gymlab.equipment', '{"selected":["barra"]}')
    const push = fakePushTransport()
    const depsA = makeDeps(userA, accountA, store, { probeTransport: fakeProbe([]), pushTransport: push.transport })
    await runLegacyLinkUntilSettled(depsA)
    await chooseLegacyLink(depsA, 'save')
    await runLegacyLinkUntilSettled(depsA)
    const progress = await readBootstrapProgress(accountA)
    if (progress && progress.uploaded < progress.total) await pushAll(userA, accountA, push.transport)
    await runLegacyLinkStep(makeDeps(userA, accountA, store, { probeTransport: fakeProbe([]), pushTransport: push.transport }))
    expect((await readLegacyLinkJournal(userA))?.phase).toBe('done')

    // Archivar claves al cambiar de cuenta (como hace applySessionWithLink al cerrar sesión).
    const written: Array<string | null> = []
    const reload = vi.fn()
    const applying = async (session: AuthSession | null, current: string | null) => {
      const result = await applySessionWithLink(session, {
        currentAccountId: () => current,
        writeActiveAccountId: (id) => void written.push(id),
        reload,
        storage: store,
        accountsEnabled: () => true,
      })
      return result
    }
    expect(await applying(null, userA)).toBe('switched')
    expect(written).toEqual([null])
    expect(store.getItem('gymlab-goals')).toBeNull()
    const archivedGoals = await new Dexie(dbNameFor(userA)).open().then(async (db) => {
      const value = await db.table('syncState').get('clientStorage:gymlab-goals')
      db.close()
      return value
    })
    expect(archivedGoals).toMatchObject({ clientStorageValue: '{"goals":{"1":99}}' })
    await restoreArchivedBrowserStorage(accountA, store)
    expect(store.getItem('gymlab-goals')).toBe('{"goals":{"1":99}}')
    store.removeItem('gymlab-goals')

    // Cuenta B: base anónima vacía → directo a su base, sin datos de A.
    written.length = 0
    expect(await applying(SESSION(userB), null)).toBe('switched')
    expect(written).toEqual([userB])
    expect(store.getItem('gymlab-goals')).toBeNull()
    expect(await Dexie.exists(dbNameFor(userB))).toBe(false)

    // Volver a entrar a A: journal done, sin re-encolar ni re-subir.
    const pushCountBefore = push.pushed.length
    const outboxBefore = (await accountA.table('syncOutbox').toArray()).length
    written.length = 0
    expect(await applying(SESSION(userA), null)).toBe('switched')
    expect(written).toEqual([userA])
    await ensureLegacyLinkJournal(userA, new Date())
    expect((await readLegacyLinkJournal(userA))?.phase).toBe('done')
    expect((await accountA.table('syncOutbox').toArray()).length).toBe(outboxBefore)
    expect(push.pushed.length).toBe(pushCountBefore)
    await cleanupAccount(userA)
    await cleanupAccount(userB)
  }, 30_000)
})

describe('F150 U7 · primera subida reanudable', () => {
  it('cortar el encolado a mitad y reintentar no duplica ni pierde filas', async () => {
    const userId = accountId()
    const store = storage()
    await seedAnon()
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    let cuts = 0
    const failingYield = async (): Promise<void> => {
      cuts += 1
      if (cuts === 1) throw new Error('app cerrada a mitad del encolado')
    }
    const deps = makeDeps(userId, account, store, {
      probeTransport: fakeProbe([]),
      chunkSize: 1,
      yieldFn: failingYield,
    })
    await runLegacyLinkUntilSettled(deps)
    await chooseLegacyLink(deps, 'save')
    const failed = await runLegacyLinkUntilSettled(deps)
    // S14: después del punto sin retorno no hay estado `failed`; el encolado se
    // reintenta solo (espera creciente) y sigue en `uploading`.
    expect(failed?.phase).toBe('uploading')
    expect(failed?.errorCode).toBe('server')
    expect(failed?.retryAt).toBeTruthy()
    const partial = (await account.table('syncOutbox').toArray()) as Array<Record<string, unknown>>
    expect(partial.length).toBeGreaterThan(0)
    expect((await readBootstrapProgress(account))?.enqueuedAt).toBeUndefined()
    // Reintento (al vencer la espera): completa solo lo que falta, sin duplicados.
    await writeLegacyLinkJournal({ ...failed!, phase: 'uploading', errorCode: undefined, failedFrom: undefined, retryAt: undefined, retryCount: undefined })
    const resumed = await runLegacyLinkUntilSettled(
      makeDeps(userId, account, store, { probeTransport: fakeProbe([]), chunkSize: 1 }),
    )
    expect(resumed?.phase, JSON.stringify(resumed)).toBe('uploading')
    const outbox = (await account.table('syncOutbox').toArray()) as Array<Record<string, unknown>>
    const keys = outbox.map((row) => `${row.tableName}:${row.recordKey}`)
    expect(new Set(keys).size).toBe(keys.length)
    const progress = await readBootstrapProgress(account)
    expect(progress?.total).toBe(outbox.length)
    expect(progress?.enqueuedAt).toBeDefined()
    const state = await account.table('syncState').get('state')
    expect((state as { bootstrap?: unknown }).bootstrap).toMatchObject({ done: true })
    await cleanupAccount(userId)
  }, 20_000)
})

describe('F150 U7 · misma historia restaurada entre dos teléfonos', () => {
  it('comparte uids y día: gana la hora más reciente, empate conserva la cuenta y no duplica', async () => {
    const userId = accountId()
    const store = storage()
    const shared = W1
    const T1 = '2025-03-01T00:00:00.000Z'
    const T2 = '2025-03-02T00:00:00.000Z'
    const serverRows: SyncPullRow[] = [
      {
        table_name: 'workouts',
        record_key: shared,
        uid: shared,
        data: {
          uid: shared, startedAt: T1, finishedAt: null, routineId: null, routineDayId: null,
          localDate: '2025-03-01', notes: 'cuenta', updatedAt: T1,
        },
        deleted: false,
        deleted_at: null,
        client_updated_at: T1,
        server_updated_at: T1,
        revision: 1,
      },
      {
        table_name: 'bodyWeight',
        record_key: '2025-03-01',
        uid: uid('bw-srv'),
        data: { localDate: '2025-03-01', weightKg: 80, createdAt: T1, updatedAt: T1 },
        deleted: false,
        deleted_at: null,
        client_updated_at: T1,
        server_updated_at: T1,
        revision: 2,
      },
    ]
    const anon = await openAnon()
    await rawPut(anon, 'workouts', [
      {
        id: 1, uid: shared, startedAt: T1, finishedAt: null, routineId: null, routineDayId: null,
        localDate: '2025-03-01', notes: 'telefono mas nuevo', updatedAt: T2,
      },
    ])
    await rawPut(anon, 'bodyWeight', [
      { id: 1, uid: uid('bw-phone'), localDate: '2025-03-01', weightKg: 81, createdAt: T1, updatedAt: T1 },
    ])
    const account = await openAccount(userId)
    await writeLegacyLinkJournal({ accountId: userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    const deps = makeDeps(userId, account, store, {
      probeTransport: fakeProbe(probeRows(['workouts', 'bodyWeight'])),
      pullTransport: fakePullTransport(serverRows),
      pushTransport: fakePushTransport().transport,
    })
    await runLegacyLinkUntilSettled(deps)
    expect((await readLegacyLinkJournal(userId))?.probe).toMatchObject({ status: 'ok', hasData: true })
    expect((await chooseLegacyLink(deps, 'merge')).ok).toBe(true)
    let journal = await readLegacyLinkJournal(userId)
    for (let i = 0; i < 20 && journal && journal.phase !== 'done'; i += 1) {
      const result = await runLegacyLinkStep(deps)
      if (!result) break
      journal = result.journal
      if (journal.phase === 'uploading' && journal.upload?.enqueuedAt) {
        const p = await readBootstrapProgress(account)
        if (p && p.uploaded < p.total) {
          await pushAll(userId, account, fakePushTransport().transport)
        }
      }
    }
    expect(journal?.phase).toBe('done')
    const workouts = (await account.table('workouts').toArray()) as Array<Record<string, unknown>>
    expect(workouts.length).toBe(1)
    expect(workouts[0].notes).toBe('telefono mas nuevo')
    const weights = (await account.table('bodyWeight').toArray()) as Array<Record<string, unknown>>
    expect(weights.length).toBe(1)
    expect(weights[0].weightKg).toBe(80)
    const outbox = (await account.table('syncOutbox').toArray()) as Array<Record<string, unknown>>
    expect(outbox.some((row) => row.tableName === 'workouts' && row.recordKey === shared && row.clientUpdatedAt === T2)).toBe(true)
    expect(outbox.some((row) => row.tableName === 'bodyWeight')).toBe(false)
    await cleanupAccount(userId)
  }, 30_000)
})

describe('F150 U7 · S11 espera de logros en la primera descarga', () => {
  it('mantiene la espera durante la descarga y la suelta al terminar, con error o vacía; tiene tope', async () => {
    const userId = accountId()
    const account = await openAccount(userId)
    const row: SyncPullRow = {
      table_name: 'workouts',
      record_key: uid('p1'),
      uid: uid('p1'),
      data: {
        uid: uid('p1'),
        startedAt: OLD,
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2025-01-01',
        notes: 'remoto',
        updatedAt: OLD,
      },
      deleted: false,
      deleted_at: null,
      client_updated_at: OLD,
      server_updated_at: OLD,
      revision: 1,
    }
    let heldDuringFetch = false
    const transport: SyncPullTransport = {
      pull: async (cursors) => {
        if ((cursors.workouts ?? 0) === 0) {
          heldDuringFetch = await isAchievementWritesHeld(account)
          return [row]
        }
        return []
      },
    }
    const pull = createPullEngine({
      db: account,
      accountId: userId,
      transport,
      getSession: async () => SESSION(userId),
      isSessionValid: () => true,
      accountsEnabled: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
    })
    const result = await pull.pull()
    expect(result.status).toBe('done')
    expect(heldDuringFetch).toBe(true)
    expect(await isAchievementWritesHeld(account)).toBe(false)
    expect((await readInitialPullHold(account))?.reason).toBe('downloaded')

    // Error de red: se suelta para no bloquear logros para siempre.
    const userErr = accountId()
    const dbErr = await openAccount(userErr)
    const failTransport: SyncPullTransport = {
      pull: async () => {
        throw Object.assign(new Error('network'), { name: 'TypeError' })
      },
    }
    const pullErr = createPullEngine({
      db: dbErr,
      accountId: userErr,
      transport: failTransport,
      getSession: async () => SESSION(userErr),
      isSessionValid: () => true,
      accountsEnabled: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
    })
    await pullErr.pull()
    expect(await isAchievementWritesHeld(dbErr)).toBe(false)
    expect((await readInitialPullHold(dbErr))?.reason).toBe('pull_error')

    // Cuenta vacía: primera descarga vacía suelta la espera.
    const userEmpty = accountId()
    const dbEmpty = await openAccount(userEmpty)
    const emptyPull = createPullEngine({
      db: dbEmpty,
      accountId: userEmpty,
      transport: fakePullTransport([]),
      getSession: async () => SESSION(userEmpty),
      isSessionValid: () => true,
      accountsEnabled: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
    })
    await emptyPull.pull()
    expect(await isAchievementWritesHeld(dbEmpty)).toBe(false)
    expect((await readInitialPullHold(dbEmpty))?.reason).toBe('downloaded')

    // Tope duro: una espera vieja no bloquea.
    await putRaw(dbEmpty, 'syncState', {
      key: 'initialPullHold',
      initialPullHold: { pending: true, startedAt: '2000-01-01T00:00:00.000Z' },
    })
    expect(await isAchievementWritesHeld(dbEmpty)).toBe(false)
    await releaseInitialPullHold(dbEmpty, 'test', new Date().toISOString())
    await cleanupAccount(userId)
    await cleanupAccount(userErr)
    await cleanupAccount(userEmpty)
  }, 25_000)

  it('las bases y activaciones de logros no se escriben mientras la espera está activa', async () => {
    // Base de cuenta activa en el singleton db (localStorage decide la base al importar).
    const userId = accountId()
    const values = new Map<string, string>([[ 'gymlab.activeAccountId', userId ]])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
      key: (index: number) => [...values.keys()][index] ?? null,
      get length() {
        return values.size
      },
    })
    vi.resetModules()
    const freshFlags = await import('@/contracts/featureFlags')
    freshFlags.setAccountsUiEnabledForTests(true)
    const { db } = await import('@/data/repositories/dexie/db')
    const { forceInitialPullHold, releaseInitialPullHold: release } = await import('@/data/sync/initialPullHold')
    const { evaluateAchievementClaims, bootstrapAchievementClaims } = await import('@/data/achievements/claimsWriter')
    await db.open()
    await forceInitialPullHold(db, new Date().toISOString(), 'test')
    const bootstrapHeld = await bootstrapAchievementClaims('2026-12-31')
    expect(bootstrapHeld.inserted).toBe(0)
    expect(await db.table('meta').get('achievementClaimsActivatedAt')).toBeUndefined()
    const outcomeHeld = await evaluateAchievementClaims({
      activationLocalDate: '2026-12-31',
      workouts: [],
      completedSets: [],
      stepDays: [],
      meals: [],
      stats: {} as never,
      collectibles: [],
    })
    expect(outcomeHeld.inserted).toEqual([])
    expect(await db.table('meta').get('achievementCumulativeBase')).toBeUndefined()
    await release(db, 'test_done', new Date().toISOString())
    const bootstrapFree = await bootstrapAchievementClaims('2026-12-31')
    expect(bootstrapFree.inserted).toBeGreaterThanOrEqual(0)
    expect(await db.table('meta').get('achievementClaimsActivatedAt')).toBeDefined()
    if (db.isOpen()) db.close()
    await Dexie.delete(dbNameFor(userId))
    vi.unstubAllGlobals()
    vi.resetModules()
    setAccountsUiEnabledForTests(true)
  }, 20_000)
})
