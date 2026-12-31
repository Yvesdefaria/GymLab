// Propósito: F150 U7 T1 — vínculo real contra Supabase local: cuenta vacía (guardar todo + primera subida) y cuenta con datos (sonda, descarga, unión, solo lo escrito), sin SQL nuevo.
// Cubre: F150 U7 T1 (S5–S7, S10, S11) · Ejecutar: npx vitest run tests/integracion/sincronizacion/supabaseLegacyLinkLocal.test.ts (se saltea si el stack local no está arriba)
import 'fake-indexeddb/auto'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient, type Session } from '@supabase/supabase-js'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { ANON_DB_NAME, backupDbNameFor, dbNameFor } from '@/domain/accountDb'
import type { AuthSession } from '@/domain/auth'
import { createSupabaseAuthRepository } from '@/data/repositories/authRepo'
import { createAuthRepoProbeTransport } from '@/data/legacyLink/probe'
import { createAuthRepoSyncPullTransport, createAuthRepoSyncTransport } from '@/data/sync/supabaseTransport'
import { createPushEngine } from '@/data/sync/push'
import {
  chooseLegacyLink,
  runLegacyLinkStep,
  runLegacyLinkUntilSettled,
  type LegacyLinkEngineDeps,
} from '@/data/legacyLink/engine'
import { readLegacyLinkJournal, writeLegacyLinkJournal, deleteLegacyLinkJournalDatabase } from '@/data/legacyLink/journal'
import { readAnonCounts } from '@/data/legacyLink/anonDb'
import { latestRestoreCopyMeta } from '@/data/maintenance/snapshot'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../../../..')
const HEALTH_URL = 'http://127.0.0.1:54321/auth/v1/health'

interface StackConfig {
  url: string
  anonKey: string
}

const parseStatusEnv = (output: string): StackConfig | null => {
  let url = ''
  let anonKey = ''
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    const match = /^([A-Z0-9_]+)="([^"]*)"$/.exec(line)
    if (!match) continue
    if (match[1] === 'API_URL') url = match[2]
    if (match[1] === 'ANON_KEY') anonKey = match[2]
  }
  return url && anonKey ? { url, anonKey } : null
}

const readLocalStack = async (): Promise<StackConfig | null> => {
  try {
    const health = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(600) })
    if (!health.ok) return null
  } catch {
    return null
  }
  try {
    const output = execSync('npx --yes supabase@3.8.0 status -o env', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 20_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return parseStatusEnv(output)
  } catch {
    return null
  }
}

const stack = await readLocalStack()
const localIt = stack ? describe : describe.skip

const opened: GymLabDB[] = []
const cleanupDbNames = new Set<string>()

const openDb = async (name: string): Promise<GymLabDB> => {
  cleanupDbNames.add(name)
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

const memoryStorage = (key: string, value: string) => {
  const values = new Map<string, string>([[key, value]])
  return {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
    removeItem: (k: string) => void values.delete(k),
  }
}

const sessionStorageKey = (url: string): string =>
  'sb-' + new URL(url).hostname.split('.')[0] + '-auth-token'

const authSessionOf = (session: Session): AuthSession => ({
  userId: session.user.id,
  email: session.user.email ?? null,
  expiresAt: new Date((session.expires_at ?? 0) * 1000).toISOString(),
  method: 'email',
})

const OLD = '2025-02-01T08:00:00.000Z'
const uidOf = (): string => randomUUID()

const makeUser = async (label: string): Promise<{ session: Session; userId: string; repo: ReturnType<typeof createSupabaseAuthRepository> }> => {
  const cfg = stack!
  const client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const email = 'link-' + label + '-' + randomUUID().slice(0, 8) + '@ejemplo.test'
  const password = 'secreto-local-123456'
  const signedUp = await client.auth.signUp({ email, password })
  if (signedUp.error) throw signedUp.error
  let session = signedUp.data.session
  if (!session) {
    const signedIn = await client.auth.signInWithPassword({ email, password })
    if (signedIn.error) throw signedIn.error
    session = signedIn.data.session
  }
  if (!session) throw new Error('sin sesion local')
  const repo = createSupabaseAuthRepository({
    readEnv: () => ({ url: cfg.url, anonKey: cfg.anonKey }),
    redirectTo: () => 'http://127.0.0.1:3000/',
    storage: memoryStorage(sessionStorageKey(cfg.url), JSON.stringify(session)),
  })
  return { session, userId: session.user.id.toLowerCase(), repo }
}

const exerciseAnon = async (): Promise<void> => {
  const anon = await openDb(ANON_DB_NAME)
  const w1 = uidOf()
  const w2 = uidOf()
  await rawPut(anon, 'workouts', [
    {
      id: 1, uid: w1, startedAt: OLD, finishedAt: null, routineId: null, routineDayId: null,
      localDate: '2025-02-01', notes: 'local 1', updatedAt: OLD,
    },
    {
      id: 2, uid: w2, startedAt: '2025-02-02T08:00:00.000Z', finishedAt: null,
      routineId: null, routineDayId: null, localDate: '2025-02-02', notes: 'local 2',
      createdAt: '2025-02-02T08:00:00.000Z',
    },
  ])
  await rawPut(anon, 'bodyWeight', [
    {
      id: 1, uid: uidOf(), localDate: '2025-02-01', weightKg: 80, createdAt: OLD, updatedAt: OLD,
    },
  ])
  await rawPut(anon, 'meta', [{ key: 'stepsGoal', value: '9000', updatedAt: OLD }])
}

localIt('F150 U7 T1 · Supabase local', () => {
  beforeAll(() => setAccountsUiEnabledForTests(true))
  afterAll(() => setAccountsUiEnabledForTests(false))
  afterEach(async () => {
    closeOpened()
    await deleteLegacyLinkJournalDatabase()
    for (const name of cleanupDbNames) {
      try {
        await Dexie.delete(name)
      } catch {
        // ya borrada
      }
    }
    cleanupDbNames.clear()
    try {
      await Dexie.delete(ANON_DB_NAME)
    } catch {
      // ya borrada
    }
  })

  it('cuenta vacía: sonda vacía, copia, une todo y la primera subida llega al servidor', async () => {
    const user = await makeUser('empty')
    const store = memoryStorage('gymlab.theme', 'night')
    const account = await openDb(dbNameFor(user.userId))
    await writeLegacyLinkJournal({ accountId: user.userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    await exerciseAnon()
    const authSession = authSessionOf(user.session)
    const deps = (): LegacyLinkEngineDeps => ({
      accountId: user.userId,
      db: account,
      storage: store as never,
      now: () => new Date(),
      getSession: async () => authSession,
      isSessionValid: () => true,
      accountsEnabled: () => true,
      probeTransport: createAuthRepoProbeTransport(user.repo),
      pullTransport: createAuthRepoSyncPullTransport(user.repo),
      pushTransport: createAuthRepoSyncTransport(user.repo),
      chunkSize: 10,
      yieldFn: async () => undefined,
    })
    const probed = await runLegacyLinkUntilSettled(deps())
    expect(probed?.probe).toMatchObject({ status: 'ok', hasData: false })
    const chosen = await chooseLegacyLink(deps(), 'save')
    expect(chosen.ok).toBe(true)
    const journal = await runLegacyLinkUntilSettled(deps())
    expect(journal?.phase, JSON.stringify(journal)).toBe('uploading')
    expect(journal?.upload?.total).toBeGreaterThan(0)
    const pushed = await createPushEngine({
      db: account,
      accountId: user.userId,
      transport: createAuthRepoSyncTransport(user.repo),
      getSession: async () => authSession,
      isSessionValid: () => true,
      accountsEnabled: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
    }).push()
    expect(pushed.status).toBe('done')
    const done = await runLegacyLinkStep(deps())
    expect(done?.journal.phase).toBe('done')
    expect(await readLegacyLinkJournal(user.userId)).toMatchObject({ phase: 'done' })
    const rows = await user.repo.probeSyncRows(user.userId)
    const counts: Record<string, number> = {}
    for (const row of rows) {
      if (!row.deleted) counts[row.tableName] = (counts[row.tableName] ?? 0) + 1
    }
    expect(counts.workouts).toBe(2)
    expect(counts.bodyWeight).toBe(1)
    expect(counts.meta).toBe(1)
    expect(await latestRestoreCopyMeta(backupDbNameFor(user.userId))).not.toBeNull()
    expect((await readAnonCounts()).hasData).toBe(false)
  }, 60_000)

  it('cuenta con datos: descarga todo, une sin duplicar y sube solo lo que escribió la unión', async () => {
    const user = await makeUser('data')
    const authSession = authSessionOf(user.session)
    const serverUid = uidOf()
    const serverWorkout = {
      table: 'workouts',
      record_key: serverUid,
      uid: serverUid,
      data: {
        uid: serverUid,
        startedAt: '2025-01-01T08:00:00.000Z',
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2025-01-01',
        notes: 'servidor',
        updatedAt: '2025-01-01T08:00:00.000Z',
      },
      deleted: false,
      client_updated_at: '2025-01-01T08:00:00.000Z',
      device: 'otro-telefono',
      send_id: randomUUID(),
    }
    const pushed = await user.repo.pushSyncRows([serverWorkout], user.userId)
    expect(pushed.results[0].status).toBe('applied')

    const account = await openDb(dbNameFor(user.userId))
    await writeLegacyLinkJournal({ accountId: user.userId, phase: 'undecided', createdAt: OLD, updatedAt: OLD })
    await exerciseAnon()
    const store = memoryStorage('gymlab.theme', 'night')
    const deps = (db: GymLabDB = account): LegacyLinkEngineDeps => ({
      accountId: user.userId,
      db,
      storage: store as never,
      now: () => new Date(),
      getSession: async () => authSession,
      isSessionValid: () => true,
      accountsEnabled: () => true,
      probeTransport: createAuthRepoProbeTransport(user.repo),
      pullTransport: createAuthRepoSyncPullTransport(user.repo),
      pushTransport: createAuthRepoSyncTransport(user.repo),
      chunkSize: 10,
      yieldFn: async () => undefined,
    })
    const probed = await runLegacyLinkUntilSettled(deps())
    expect(probed?.probe).toMatchObject({ status: 'ok', hasData: true })
    expect(probed?.probe?.status === 'ok' ? probed.probe.tableCounts.workouts : -1).toBe(1)
    expect((await chooseLegacyLink(deps(), 'merge')).ok).toBe(true)
    // Sonda -> copia -> descarga -> unión -> verificación -> vinculado -> vaciado -> subida
    let journal = await readLegacyLinkJournal(user.userId)
    for (let i = 0; i < 20 && journal && journal.phase !== 'done'; i += 1) {
      const result = await runLegacyLinkStep(deps())
      if (!result) break
      journal = result.journal
      if (journal.phase === 'uploading' && journal.upload?.enqueuedAt) {
        const push = await createPushEngine({
          db: account,
          accountId: user.userId,
          transport: createAuthRepoSyncTransport(user.repo),
          getSession: async () => authSession,
          isSessionValid: () => true,
          accountsEnabled: () => true,
          isActiveWorkout: () => false,
          isReadOnly: () => false,
          isResetInProgress: () => false,
          isRestoreInProgress: () => false,
        }).push()
        expect(push.status).toBe('done')
      }
    }
    expect(journal?.phase, JSON.stringify(journal)).toBe('done')
    const workouts = (await account.table('workouts').toArray()) as Array<Record<string, unknown>>
    expect(workouts.length).toBe(3)
    expect(workouts.some((w) => w.uid === serverUid && w.notes === 'servidor')).toBe(true)
    expect(await account.table('bodyWeight').count()).toBe(1)
    // El servidor tiene las dos locales nuevas + la del servidor; la de la cuenta no se re-subió.
    const rows = await user.repo.probeSyncRows(user.userId)
    const counts: Record<string, number> = {}
    for (const row of rows) {
      if (!row.deleted) counts[row.tableName] = (counts[row.tableName] ?? 0) + 1
    }
    expect(counts.workouts).toBe(3)
    expect(counts.bodyWeight).toBe(1)
    expect(counts.meta).toBe(1)
    expect((await readAnonCounts()).hasData).toBe(false)
  }, 90_000)
})
