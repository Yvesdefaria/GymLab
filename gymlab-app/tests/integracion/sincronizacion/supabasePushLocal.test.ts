// Propósito: Motor de subida y adaptador real de Supabase local (S3/T1): dos usuarios aislados por RLS, replay idempotente, stale, rechazo, corte de red con reintento y token vencido con cola intacta.
// Cubre: F150 U4 (S3, S4, diseño §3.4, §4.3) · Ejecutar: npx vitest run tests/integracion/sincronizacion/supabasePushLocal.test.ts (se saltea si el stack local no está arriba)
import 'fake-indexeddb/auto'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { AuthSession } from '@/domain/auth'
import type { SyncOutboxRow, SyncPushRow, SyncPushTransport } from '@/domain/sync'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import { createPushEngine } from '@/data/sync/push'
import { createAuthRepoSyncTransport } from '@/data/sync/supabaseTransport'
import { createSupabaseAuthRepository } from '@/data/repositories/authRepo'
import { closeOpened, openDbWithHooks } from '../../helpers/sincronizacion/syncDb'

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

const memoryStorage = (initial?: { key: string; value: string }) => {
  const values = new Map<string, string>()
  if (initial) values.set(initial.key, initial.value)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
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

const OLD = '2025-01-01T08:00:00.000Z'
const notes = (uid: string): string => 'nota-' + uid

const addWorkout = (db: GymLabDB, uid: string, extra: Record<string, unknown> = {}) =>
  db.table('workouts').add({
    id: 1,
    uid,
    startedAt: OLD,
    finishedAt: null,
    routineId: null,
    routineDayId: null,
    localDate: '2026-12-22',
    notes: notes(uid),
    ...extra,
  } as never)

interface TestUser {
  session: Session
  client: SupabaseClient
}

const makeUser = async (label: string): Promise<TestUser> => {
  const cfg = stack!
  const client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const email = 'push-' + label + '-' + randomUUID().slice(0, 8) + '@ejemplo.test'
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
  return { session, client }
}

const authRepoFor = (user: TestUser, options: { session?: Session; fetch?: typeof fetch } = {}) => {
  const cfg = stack!
  const storage = memoryStorage({
    key: sessionStorageKey(cfg.url),
    value: JSON.stringify(options.session ?? user.session),
  })
  return createSupabaseAuthRepository({
    readEnv: () => ({ url: cfg.url, anonKey: cfg.anonKey }),
    redirectTo: () => 'http://127.0.0.1:3000/',
    storage,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  })
}

const outbox = async (db: GymLabDB): Promise<SyncOutboxRow[]> =>
  (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]

const serverRowsFor = async (client: SupabaseClient, recordKey: string) => {
  const { data, error } = await client
    .from('sync_records')
    .select('record_key, table_name, data, deleted, revision, client_updated_at')
    .eq('record_key', recordKey)
  if (error) throw error
  return (data ?? []) as Array<Record<string, unknown>>
}

let userA: TestUser
let userB: TestUser
const openedDbs: GymLabDB[] = []

const openUserDb = async (user: TestUser): Promise<GymLabDB> => {
  const db = await openDbWithHooks(dbNameFor(user.session.user.id))
  openedDbs.push(db)
  return db
}

beforeAll(async () => {
  if (!stack) return
  setAccountsUiEnabledForTests(true)
  userA = await makeUser('a')
  userB = await makeUser('b')
}, 40_000)

afterEach(async () => {
  openedDbs.splice(0)
  await closeOpened()
})

afterAll(() => {
  setAccountsUiEnabledForTests(false)
})

afterAll(async () => {
  // Solo bases fake-indexeddb locales del test; el stack Supabase se apaga con la CLI.
})

localIt('subida real contra Supabase local (UI de cuentas en tests)', () => {
  it('dos usuarios aislados por RLS: cada uno sube y solo ve lo suyo; sin permiso de escritura directa', async () => {
    const uidA = randomUUID()
    const uidB = randomUUID()
    const dbA = await openUserDb(userA)
    await addWorkout(dbA, uidA)
    const transportA = createAuthRepoSyncTransport(authRepoFor(userA))
    const resultA = await createPushEngine({
      db: dbA,
      transport: transportA,
      getSession: async () => authSessionOf(userA.session),
      isSessionValid: () => true,
    }).push()
    expect(resultA.status).toBe('done')
    expect((await outbox(dbA))[0].status).toBe('sent')

    const dbB = await openUserDb(userB)
    await addWorkout(dbB, uidB)
    const transportB = createAuthRepoSyncTransport(authRepoFor(userB))
    const resultB = await createPushEngine({
      db: dbB,
      transport: transportB,
      getSession: async () => authSessionOf(userB.session),
      isSessionValid: () => true,
    }).push()
    expect(resultB.status).toBe('done')

    expect(await serverRowsFor(userA.client, uidA)).toHaveLength(1)
    expect(await serverRowsFor(userA.client, uidB)).toHaveLength(0)
    expect(await serverRowsFor(userB.client, uidA)).toHaveLength(0)
    expect(await serverRowsFor(userB.client, uidB)).toHaveLength(1)

    const directInsert = await userB.client.from('sync_records').insert({
      user_id: userB.session.user.id,
      table_name: 'workouts',
      record_key: randomUUID(),
      data: {},
      client_updated_at: new Date().toISOString(),
      revision: 999999,
    })
    expect(directInsert.error).not.toBeNull()
  }, 60_000)

  it('replay idempotente (stale) y una versión más vieja no cambia el registro', async () => {
    const uid = randomUUID()
    const db = await openUserDb(userA)
    await addWorkout(db, uid, { finishedAt: null, notes: 'v1' })
    const [initial] = await outbox(db)
    await db.table('syncOutbox').update(initial.seq as number, {
      clientUpdatedAt: '2026-01-01T00:00:00.000Z',
    })
    const authRepo = authRepoFor(userA)
    const realTransport = createAuthRepoSyncTransport(authRepo)
    let sentRows: SyncPushRow[] = []
    const captureTransport: SyncPushTransport = {
      async push(rows, options) {
        sentRows = JSON.parse(JSON.stringify(rows)) as SyncPushRow[]
        return realTransport.push(rows, options)
      },
    }
    const engine = createPushEngine({
      db,
      transport: captureTransport,
      getSession: () => authRepo.getSession(),
      isSessionValid: () => true,
    })
    expect((await engine.push()).status).toBe('done')
    expect(sentRows).toHaveLength(1)

    const replay = await realTransport.push(sentRows, { userId: userA.session.user.id })
    expect(replay.results).toEqual([{ index: 1, status: 'stale' }])
    const older = await realTransport.push(
      [{ ...sentRows[0], client_updated_at: '2020-01-01T00:00:00.000Z', data: { ...sentRows[0].data, notes: 'viejo' } }],
      { userId: userA.session.user.id },
    )
    expect(older.results).toEqual([{ index: 1, status: 'stale' }])
    const newer = await realTransport.push(
      [
        {
          ...sentRows[0],
          send_id: randomUUID(),
          client_updated_at: '2026-01-02T00:00:00.000Z',
          data: { ...sentRows[0].data, notes: 'v2' },
        },
      ],
      { userId: userA.session.user.id },
    )
    expect(newer.results).toEqual([{ index: 1, status: 'applied' }])
    const rows = await serverRowsFor(userA.client, uid)
    expect(rows).toHaveLength(1)
    expect((rows[0].data as Record<string, unknown>).notes).toBe('v2')
  }, 60_000)

  it('D1: reenvío idéntico con hora futura recortada queda stale y no pisa una edición posterior', async () => {
    const uid = randomUUID()
    const authRepo = authRepoFor(userA)
    const transport = createAuthRepoSyncTransport(authRepo)
    const row: SyncPushRow = {
      table: 'workouts',
      record_key: uid,
      uid,
      data: { uid, localDate: '2026-12-22', notes: 'futura' },
      deleted: false,
      client_updated_at: '2099-01-01T00:00:00.000Z',
      send_id: 'integration-d1-a1',
    }
    const first = await transport.push([row], { userId: userA.session.user.id })
    expect(first.results).toEqual([{ index: 1, status: 'applied' }])
    const stored = (await serverRowsFor(userA.client, uid))[0]
    const storedTs = Date.parse(String(stored?.['client_updated_at'] ?? ''))
    await new Promise((resolve) => setTimeout(resolve, 20))
    const bRow: SyncPushRow = {
      table: 'workouts',
      record_key: uid,
      uid,
      data: { uid, localDate: '2026-12-22', notes: 'correcta' },
      deleted: false,
      client_updated_at: new Date(storedTs + 1000).toISOString(),
      send_id: 'integration-d1-b1',
    }
    const bResult = await transport.push([bRow], { userId: userA.session.user.id })
    expect(bResult.results).toEqual([{ index: 1, status: 'applied' }])
    const replay = await transport.push([row], { userId: userA.session.user.id })
    expect(replay.results).toEqual([{ index: 1, status: 'stale' }])
    const rows = await serverRowsFor(userA.client, uid)
    expect(rows).toHaveLength(1)
    expect((rows[0].data as Record<string, unknown>).notes).toBe('correcta')
  }, 60_000)

  it('una fila rechazada por el servidor queda failed visible sin frenar a las demás', async () => {
    const okUid = randomUUID()
    const hugeUid = randomUUID()
    const db = await openUserDb(userA)
    await addWorkout(db, okUid)
    await addWorkout(db, hugeUid, { id: 2, localDate: '2026-12-23', notes: 'x'.repeat(70_000) })
    const transport = createAuthRepoSyncTransport(authRepoFor(userA))
    const result = await createPushEngine({
      db,
      transport,
      getSession: async () => authSessionOf(userA.session),
      isSessionValid: () => true,
    }).push()
    expect(result.status).toBe('done')
    expect(result.failed).toBe(1)
    const entries = await outbox(db)
    expect(entries.find((e) => e.recordKey === hugeUid)).toMatchObject({
      status: 'failed',
      lastError: 'invalid_data',
    })
    expect(entries.find((e) => e.recordKey === okUid)?.status).toBe('sent')
    expect(await serverRowsFor(userA.client, okUid)).toHaveLength(1)
    expect(await serverRowsFor(userA.client, hugeUid)).toHaveLength(0)
    expect(await db.table('workouts').count()).toBe(2)
  }, 60_000)

  it('corte de red con respuesta perdida: reintento idempotente completo sin duplicar', async () => {
    const uid = randomUUID()
    const db = await openUserDb(userB)
    await addWorkout(db, uid)
    const realFetch = globalThis.fetch.bind(globalThis)
    let cut = true
    const fetchImpl: typeof fetch = async (input, init) => {
      const response = await realFetch(input as RequestInfo, init)
      if (cut && String(input).includes('/rest/v1/rpc/sync_push')) {
        cut = false
        await response.clone().text().catch(() => '')
        throw new TypeError('Failed to fetch')
      }
      return response
    }
    const authRepo = authRepoFor(userB, { fetch: fetchImpl })
    const transport = createAuthRepoSyncTransport(authRepo)
    let now = new Date()
    const engine = createPushEngine({
      db,
      transport,
      getSession: () => authRepo.getSession(),
      isSessionValid: () => true,
      now: () => now,
    })
    const first = await engine.push()
    expect(first.status).toBe('offline')
    expect(await serverRowsFor(userB.client, uid)).toHaveLength(1)
    const [pending] = await outbox(db)
    expect(pending).toMatchObject({ status: 'pending', attempts: 1 })
    now = new Date(Date.parse(pending.nextAttemptAt!) + 1)
    const second = await engine.push()
    expect(second.status).toBe('done')
    expect((await outbox(db))[0].status).toBe('sent')
    expect(await serverRowsFor(userB.client, uid)).toHaveLength(1)
  }, 60_000)

  it('token vencido / refresh inválido: needs_reauth con la cola intacta', async () => {
    const uid = randomUUID()
    const db = await openUserDb(userA)
    await addWorkout(db, uid)
    const invalidSession: Session = {
      ...userA.session,
      access_token: 'vencido.invalido.token',
      refresh_token: 'refresh-invalido',
      expires_at: Math.floor(Date.now() / 1000) - 3600,
      expires_in: 0,
    }
    const badRepo = authRepoFor(userA, { session: invalidSession })
    const transport = createAuthRepoSyncTransport(badRepo)
    const before = await outbox(db)
    const result = await createPushEngine({
      db,
      transport,
      getSession: async () => authSessionOf(userA.session),
      isSessionValid: () => true,
    }).push()
    expect(result.status).toBe('needs_reauth')
    expect(await outbox(db)).toEqual(before)
    expect(await db.table('workouts').count()).toBe(1)
  }, 60_000)
})
