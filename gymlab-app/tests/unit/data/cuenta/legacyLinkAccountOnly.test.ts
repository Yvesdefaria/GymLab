// Propósito: F150 U7 T2 (S2, S5–S8, S9) — «Usar solo los de la cuenta»: copia comprobada, descarga completa, marcado, vaciado y fin sin unión ni primera subida; la base anónima queda vacía, la cuenta conserva solo lo suyo y las claves de navegador pasan a la cuenta.
// Cubre: F150 U7 (S3, S5–S9, L2) · Ejecutar: npx vitest run tests/unit/data/cuenta/legacyLinkAccountOnly.test.ts
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import Dexie from 'dexie'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor, backupDbNameFor, ANON_DB_NAME } from '@/domain/accountDb'
import type { AuthSession } from '@/domain/auth'
import type { LegacyLinkJournal, SyncProbeRow, SyncProbeTransport } from '@/domain/legacyLink'
import type { SyncPushTransport } from '@/domain/sync'
import type { SyncPullRow, SyncPullTransport } from '@/domain/syncPull'
import {
  chooseLegacyLink,
  ensureLegacyLinkJournal,
  runLegacyLinkStep,
  runLegacyLinkUntilSettled,
  type LegacyLinkEngineDeps,
} from '@/data/legacyLink/engine'
import { readLegacyLinkJournal, writeLegacyLinkJournal } from '@/data/legacyLink/journal'
import { readAnonCounts } from '@/data/legacyLink/anonDb'
import { readBootstrapProgress } from '@/data/legacyLink/firstUpload'
import { readInitialPullHold, isAchievementWritesHeld } from '@/data/sync/initialPullHold'
import { LEGACY_LINKED_STORAGE_KEY } from '@/data/bootGateLinked'
import { latestLinkCopyMeta, latestRestoreOnlyCopyMeta } from '@/data/maintenance/snapshot'
import { listLegacyLinkJournals } from '@/data/legacyLink/journal'

const opened: GymLabDB[] = []
const accountId = (): string => randomUUID()
const uid = (label: string): string => {
  const hex = Buffer.from(label.padEnd(12, '0')).toString('hex').slice(0, 12)
  return `0190a000-0000-7000-8000-${hex}`.slice(0, 36)
}
const OLD = '2025-01-01T08:00:00.000Z'

const SESSION = (userId: string): AuthSession => ({
  userId,
  email: 'link@ejemplo.test',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email',
})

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
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(table, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    const store = tx.objectStore(table)
    store.clear()
    for (const row of rows) store.put(row)
  })
}

const W1 = uid('w1')
const WS1 = uid('ws1')
const P1 = uid('p1')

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
  chunkSize: 2,
  yieldFn: async () => undefined,
  ...overrides,
})

const serverRows: SyncPullRow[] = [
  {
    table_name: 'workouts',
    record_key: uid('srv1'),
    uid: uid('srv1'),
    data: {
      uid: uid('srv1'),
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
]

const fakePull: SyncPullTransport = {
  pull: async (cursors, options) => {
    const filtered = serverRows
      .filter((row) => Number(row.revision ?? 0) > (cursors[row.table_name] ?? 0))
      .sort((a, b) => Number(a.revision) - Number(b.revision))
    return filtered.slice(0, options.limit)
  },
}

const probeRows: SyncProbeRow[] = [{ tableName: 'workouts', deleted: false }]
const fakeProbe: SyncProbeTransport = { probe: async () => probeRows }

beforeAll(() => {
  setAccountsUiEnabledForTests(true)
})
afterAll(() => {
  setAccountsUiEnabledForTests(false)
})
afterEach(async () => {
  closeOpened()
  await Dexie.delete('GymLabLinkJournal')
  await Dexie.delete(ANON_DB_NAME)
})

describe('F150 U7 · «Usar solo los de la cuenta» (accountOnly)', () => {
  it('copia comprobada, descarga completa, marca, vacía y termina sin unión ni primera subida', async () => {
    const userId = accountId()
    const store = storage()
    const anon = await openDb(ANON_DB_NAME)
    await rawPut(anon, 'workouts', [
      {
        id: 1, uid: W1, startedAt: OLD, finishedAt: null, routineId: null, routineDayId: null,
        localDate: '2025-01-01', notes: 'teléfono', updatedAt: OLD,
      },
    ])
    await rawPut(anon, 'workoutSets', [
      {
        id: 1, uid: WS1, workoutId: 1, exerciseId: 1, setNumber: 1, weightKg: 90,
        reps: 5, completed: true, createdAt: OLD, updatedAt: OLD,
      },
    ])
    await rawPut(anon, 'profile', [{ id: 1, uid: P1, displayName: 'Yves', weeklyGoal: 5, updatedAt: OLD }])
    await rawPut(anon, 'meta', [
      { key: 'profileName', value: '"Yves"', updatedAt: OLD },
      { key: 'stepsGoal', value: '10000', updatedAt: OLD },
      { key: 'avatarUri', value: 'data:image/png;base64,AVATAR', updatedAt: OLD },
      { key: 'settings', value: '{"language":"es"}', updatedAt: OLD },
    ])
    await rawPut(anon, 'progressPhotos', [
      { id: 1, localDate: '2025-01-01', frontUri: 'data:image/png;base64,FOTO', sideUri: null, backUri: null, createdAt: OLD },
    ])
    store.setItem('gymlab-goals', '{"goals":{"1":120}}')
    store.setItem('gymlab.theme', 'night')

    let account = await openDb(dbNameFor(userId))
    await ensureLegacyLinkJournal(userId)

    const pushCalls: unknown[] = []
    const push: SyncPushTransport = {
      push: async (rows) => {
        pushCalls.push(rows)
        return { results: rows.map((_row, index) => ({ index: index + 1, status: 'applied' as const })) }
      },
    }
    const deps = (db: GymLabDB) =>
      makeDeps(userId, db, store, { probeTransport: fakeProbe, pullTransport: fakePull, pushTransport: push })

    // Sonda y decisión
    await runLegacyLinkUntilSettled(deps(account))
    const probed = await readLegacyLinkJournal(userId)
    expect(probed?.phase).toBe('probing')
    expect(probed?.probe?.status).toBe('ok')
    expect(probed?.probe?.status === 'ok' && probed.probe.hasData).toBe(true)

    const chosen = await chooseLegacyLink(deps(account), 'accountOnly')
    expect(chosen.ok).toBe(true)

    // Cortar y reabrir en cada paso: nunca pierde ni duplica.
    const seenPhases: string[] = []
    let journal: LegacyLinkJournal | null = null
    for (let guard = 0; guard < 24; guard += 1) {
      closeOpened()
      account = await openDb(dbNameFor(userId))
      const before = await readLegacyLinkJournal(userId)
      if (!before) break
      seenPhases.push(before.phase)
      if (before.phase === 'done' || before.phase === 'failed' || before.phase === 'cancelled') {
        journal = before
        break
      }
      const result = await runLegacyLinkStep(deps(account))
      if (!result) break
      journal = result.journal
      if (result.journal.phase === 'done' || result.journal.phase === 'failed') break
    }
    expect(journal?.phase, JSON.stringify(journal)).toBe('done')
    expect(seenPhases).toEqual(
      expect.arrayContaining(['copying', 'downloading', 'verifying', 'linked', 'emptied', 'uploading']),
    )
    expect(seenPhases).not.toContain('merging')

    closeOpened()
    account = await openDb(dbNameFor(userId))
    // La cuenta solo tiene lo descargado; nada del teléfono se unió ni se subió.
    const accountWorkouts = (await account.table('workouts').toArray()) as Array<Record<string, unknown>>
    expect(accountWorkouts).toHaveLength(1)
    expect(accountWorkouts[0].uid).toBe(uid('srv1'))
    expect(accountWorkouts[0].notes).toBe('servidor')
    expect(accountWorkouts[0].updatedAt).toBe('2024-12-01T08:00:00.000Z')
    expect(await account.table('workoutSets').count()).toBe(0)
    expect(await account.table('progressPhotos').count()).toBe(0)
    expect((await account.table('profile').get(1) as { displayName?: string } | undefined)?.displayName).not.toBe('Yves')
    // Primera subida marcada como hecha con 0 filas (no bloquea el reset)
    const progress = await readBootstrapProgress(account)
    expect(progress).toMatchObject({ total: 0, uploaded: 0, source: 'accountOnly' })
    expect(progress?.doneAt).toBeTruthy()
    expect((await account.table('syncState').get('state'))?.bootstrap).toMatchObject({
      done: true,
      total: 0,
      source: 'accountOnly',
    })
    expect(await account.table('syncOutbox').count()).toBe(0)
    expect(pushCalls).toHaveLength(0)
    // La espera de logros se suelta y nada quedó en cola de logros
    expect((await readInitialPullHold(account))?.pending).toBe(false)
    expect(await isAchievementWritesHeld(account, Date.now())).toBe(false)
    // Marca, base anónima vacía y claves de navegador en la cuenta
    expect(store.getItem(LEGACY_LINKED_STORAGE_KEY)).toBe('1')
    expect((await readAnonCounts()).hasData).toBe(false)
    expect(store.getItem('gymlab-goals')).toBeNull()
    expect(store.getItem('gymlab.theme')).toBe('night')
    expect(await account.table('syncState').get('clientStorage:gymlab-goals')).toMatchObject({
      clientStorageValue: '{"goals":{"1":120}}',
    })
    // Copia previa al vínculo: existe, se distingue de la copia previa a restaurar y trae las claves
    const backupDb = backupDbNameFor(userId)
    const linkMeta = await latestLinkCopyMeta(backupDb)
    expect(linkMeta).not.toBeNull()
    expect(await latestRestoreOnlyCopyMeta(backupDb)).toBeNull()
    expect(linkMeta?.tableCounts.workouts).toBe(1)
    expect(linkMeta?.tableCounts.__browserStorage).toBe(1)
    // Re-login con la decisión hecha no repite la unión ni la subida
    const journals = await listLegacyLinkJournals()
    expect(journals.find((entry) => entry.accountId === userId)?.phase).toBe('done')
    await writeLegacyLinkJournal({ ...journal!, updatedAt: new Date().toISOString() })
    expect(pushCalls).toHaveLength(0)
  }, 30_000)
})
