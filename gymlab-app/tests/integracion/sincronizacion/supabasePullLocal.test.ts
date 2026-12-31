// Propósito: Bajada y aplicación reales contra Supabase local (S3/U5): push/pull por RPC con RLS, descarga, actualización remota, conflicto con outbox y 401; modelo de convergencia de dos dispositivos contra el SQL real cuando el stack está arriba.
// Cubre: F150 U5 (S3, S5, S2, diseño §3.5, §4.4, §5, §8 fila U5) · Ejecutar: npx vitest run tests/integracion/sincronizacion/supabasePullLocal.test.ts (se saltea si el stack local no está arriba)
import 'fake-indexeddb/auto'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import type { SyncPushRow } from '@/domain/sync'
import { createAuthRepoSyncPullTransport } from '@/data/sync/supabaseTransport'
import { createPullEngine } from '@/data/sync/pull'
import { createSupabaseAuthRepository } from '@/data/repositories/authRepo'
import { closeOpened, openDbWithHooks } from '../../helpers/sincronizacion/syncDb'
import { rowsOf } from '../../helpers/sincronizacion/pullFixtures'
import { runConvergenceModel } from '../../helpers/sincronizacion/convergenceModel'
import { readServerClock } from '../../helpers/sincronizacion/localStack'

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

const memoryStorage = (initial: { key: string; value: string }) => {
  const values = new Map<string, string>([[initial.key, initial.value]])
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

interface TestUser {
  session: Session
  client: SupabaseClient
}

const makeUser = async (label: string): Promise<TestUser> => {
  const cfg = stack!
  const client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const email = 'pull-' + label + '-' + randomUUID().slice(0, 8) + '@ejemplo.test'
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

const authRepoFor = (
  user: TestUser,
  options: { session?: Session; fetch?: typeof fetch } = {},
) => {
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

const authSessionOf = (session: Session) => ({
  userId: session.user.id,
  email: session.user.email ?? null,
  expiresAt: new Date((session.expires_at ?? 0) * 1000).toISOString(),
  method: 'email' as const,
})

const T0 = '2026-12-01T10:00:00.000Z'
const T1 = '2026-12-02T10:00:00.000Z'

const wireWorkout = (uid: string, notes: string, ts: string): SyncPushRow => ({
  table: 'workouts',
  record_key: uid,
  uid,
  data: {
    uid,
    startedAt: T0,
    finishedAt: null,
    routineId: null,
    routineDayId: null,
    localDate: '2026-12-01',
    notes,
    updatedAt: ts,
  },
  deleted: false,
  client_updated_at: ts,
  device: 'integration',
  send_id: randomUUID(),
})

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  await closeOpened()
})

afterAll(() => {
  setAccountsUiEnabledForTests(false)
})

localIt('bajada real contra Supabase local (U5)', () => {
  it('descarga completa, actualización remota, conflicto con pendiente local y sin re-encolar', async () => {
    const user = await makeUser('basic')
    const authRepo = authRepoFor(user)
    const userId = user.session.user.id
    const workoutUid = randomUUID()
    const weightDate = '2026-12-01'
    const pushed = await authRepo.pushSyncRows(
      [
        wireWorkout(workoutUid, 'remoto-v1', T0),
        {
          table: 'bodyWeight',
          record_key: weightDate,
          data: {
            localDate: weightDate,
            weightKg: 80,
            createdAt: T0,
            updatedAt: T0,
          },
          deleted: false,
          client_updated_at: T0,
          device: 'integration',
          send_id: randomUUID(),
        },
      ],
      userId,
    )
    expect(pushed.results.map((r) => r.status)).toEqual(['applied', 'applied'])

    const db = await openDbWithHooks(dbNameFor(userId))
    const pullTransport = createAuthRepoSyncPullTransport(authRepo)
    const pull = createPullEngine({
      db,
      transport: pullTransport,
      getSession: async () => authSessionOf(user.session),
      isSessionValid: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      accountsEnabled: () => true,
      now: () => new Date(),
      ownerId: 'integration-pull',
    })
    const first = await pull.pull()
    expect(first.status).toBe('done')
    expect((await rowsOf(db, 'workouts'))[0]).toMatchObject({ uid: workoutUid, notes: 'remoto-v1' })
    expect((await rowsOf(db, 'bodyWeight'))[0]).toMatchObject({ localDate: weightDate, weightKg: 80 })
    expect(await rowsOf(db, 'syncOutbox')).toEqual([])

    // Actualización remota más nueva: el pull la aplica.
    const updated = await authRepo.pushSyncRows([wireWorkout(workoutUid, 'remoto-v2', T1)], userId)
    expect(updated.results).toEqual([{ index: 1, status: 'applied' }])
    const second = await pull.pull()
    expect(second.status).toBe('done')
    expect((await rowsOf(db, 'workouts'))[0].notes).toBe('remoto-v2')

    // Un pendiente local más nuevo no se pisa.
    await db.table('workouts').update(1, { notes: 'local-nuevo' } as never)
    const third = await pull.pull()
    expect(third.status).toBe('done')
    expect((await rowsOf(db, 'workouts'))[0].notes).toBe('local-nuevo')
    expect((await rowsOf(db, 'syncOutbox'))[0]).toMatchObject({ status: 'pending' })
  }, 90_000)

  it('sin sesión válida (401) queda needs_reauth sin tocar datos ni cursores', async () => {
    const user = await makeUser('reauth')
    const db = await openDbWithHooks(dbNameFor(user.session.user.id))
    const invalidSession: Session = {
      ...user.session,
      access_token: 'vencido.invalido.token',
      refresh_token: 'refresh-invalido',
      expires_at: Math.floor(Date.now() / 1000) - 3600,
      expires_in: 0,
    }
    const badRepo = authRepoFor(user, { session: invalidSession })
    const before = await rowsOf(db, 'syncCursors')
    const result = await createPullEngine({
      db,
      transport: createAuthRepoSyncPullTransport(badRepo),
      getSession: async () => authSessionOf(user.session),
      isSessionValid: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      accountsEnabled: () => true,
      now: () => new Date(),
      ownerId: 'integration-pull-401',
    }).pull()
    expect(result.status).toBe('needs_reauth')
    expect(await rowsOf(db, 'syncCursors')).toEqual(before)
    expect(await rowsOf(db, 'syncOutbox')).toEqual([])
  }, 90_000)

  it('30 semillas de tres dispositivos convergen contra el SQL real (páginas 1, 7 y 500)', async () => {
    const pageSizes = [1, 7, 500] as const
    const started = Date.now()
    for (let index = 0; index < 30; index += 1) {
      const user = await makeUser('conv' + index)
      const authRepo = authRepoFor(user)
      const userId = user.session.user.id
      const pageSize = pageSizes[index % pageSizes.length]
      const result = await runConvergenceModel({
        seed: 1322 + index * 37,
        accountId: userId,
        operationsPerDevice: 10,
        pageSize,
        baseClockMs: Date.now(),
        maxRounds: 120,
        // Reloj real del Postgres local frente al del host: si Docker retrocede el
        // reloj, el modelo lo reporta como entorno (y no como divergencia).
        serverClock: readServerClock,
        server: {
          async push(uid, rows) {
            return authRepo.pushSyncRows(rows, uid)
          },
          async pull(_uid, cursors, limit) {
            return authRepo.pullSyncRows(cursors, limit, userId)
          },
        },
      })
      // Si esta aserción falla con el reloj del servidor retrocedido, el error del
      // modelo lo reporta como entorno e incluye este fallo original.
      expect(result.operations, `seed=${1322 + index * 37}`).toBe(30)
    }
    expect(Date.now() - started).toBeLessThan(240_000)
  }, 260_000)
})
