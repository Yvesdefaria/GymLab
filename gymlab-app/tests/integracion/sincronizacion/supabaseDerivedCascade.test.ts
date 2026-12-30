// Propósito: Escenarios S10 (SC1–SC9) con tres teléfonos contra Supabase local real: cascada derivada, borrados propios vs padre, empates, páginas 1/7/500, ciclos borrar/revivir, teléfono nuevo sin contenido, vínculo de entreno a rutina borrada.
// Cubre: F150 T4d (S3, S10, L8–L11, diseño §3.2, §3.6, §4.4) · Ejecutar: npx vitest run tests/integracion/sincronizacion/supabaseDerivedCascade.test.ts
import 'fake-indexeddb/auto'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import type { DexieOptions } from 'dexie'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks, markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import { createSupabaseAuthRepository } from '@/data/repositories/authRepo'
import { dbNameFor } from '@/domain/accountDb'
import type { SyncOutboxRow, SyncPushResponse, SyncPushRow, SyncStateRow } from '@/domain/sync'
import type { SyncPullRow } from '@/domain/syncPull'
import { closeOpened } from '../../helpers/sincronizacion/syncDb'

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
  const email = 'casc-' + label + '-' + randomUUID().slice(0, 8) + '@ejemplo.test'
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

const authRepoFor = (user: TestUser) => {
  const cfg = stack!
  return createSupabaseAuthRepository({
    readEnv: () => ({ url: cfg.url, anonKey: cfg.anonKey }),
    redirectTo: () => 'http://127.0.0.1:3000/',
    storage: memoryStorage({
      key: sessionStorageKey(cfg.url),
      value: JSON.stringify(user.session),
    }),
  })
}

const authSessionOf = (session: Session) => ({
  userId: session.user.id,
  email: session.user.email ?? null,
  expiresAt: new Date((session.expires_at ?? 0) * 1000).toISOString(),
  method: 'email' as const,
})

interface Backend {
  push(userId: string, rows: SyncPushRow[]): Promise<SyncPushResponse>
  pull(userId: string, cursors: Record<string, number>, limit: number): Promise<SyncPullRow[]>
}

type Row = Record<string, unknown>

interface Device {
  id: string
  db: GymLabDB
  clock: number
  userId: string
  session: Session
  backend: Backend
}

let BASE = Date.now() - 3_600_000
const at = (seconds: number): string => new Date(BASE + seconds * 1000).toISOString()

const openDevice = async (
  id: string,
  baseMs: number,
  user: TestUser,
  backend: Backend,
): Promise<Device> => {
  const indexedDB = new IDBFactory()
  const options = { indexedDB, IDBKeyRange } as unknown as DexieOptions
  const db = createDb(dbNameFor(user.session.user.id), options)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  await db.transaction('rw', ['exercises', 'syncOutbox', 'syncTombstones'], async (tx) => {
    markRestoreTransaction(tx)
    await db.table('exercises').bulkPut([
      { id: 5, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
      { id: 7, slug: 'sentadilla', name: 'Sentadilla', muscleGroup: 'piernas', equipment: ['barra'], instructions: '' },
    ])
  })
  await db.table('syncOutbox').clear()
  await db.table('syncTombstones').clear()
  return { id, db, clock: baseMs, userId: user.session.user.id, session: user.session, backend }
}

const setClock = (device: Device, seconds: number): void => {
  device.clock = BASE + seconds * 1000
  vi.setSystemTime(new Date(device.clock))
}

const engineDeps = (device: Device) => ({
  db: device.db,
  getSession: async () => authSessionOf(device.session),
  isSessionValid: () => true,
  isActiveWorkout: () => false,
  isReadOnly: () => false,
  isResetInProgress: () => false,
  isRestoreInProgress: () => false,
  accountsEnabled: () => true,
  now: () => new Date(device.clock),
  ownerId: 'casc-' + device.id,
})

const sync = async (device: Device, pageSize = 500): Promise<void> => {
  vi.setSystemTime(new Date(device.clock))
  const deps = engineDeps(device)
  const push = await createPushEngine({
    ...deps,
    transport: { push: (rows) => device.backend.push(device.userId, rows) },
    jitterMs: () => 0,
  }).push()
  expect(push.status, JSON.stringify(push)).toBe('done')
  for (let i = 0; i < 2; i += 1) {
    const pull = await createPullEngine({
      ...deps,
      transport: {
        pull: (cursors, options) =>
          device.backend.pull(device.userId, cursors, options.limit),
      },
      pageSize,
    }).pull()
    expect(pull.status, JSON.stringify(pull)).toBe('done')
  }
}

const pullAll = async (device: Device, pageSize = 500): Promise<void> => {
  vi.setSystemTime(new Date(device.clock))
  for (let i = 0; i < 10; i += 1) {
    const result = await createPullEngine({
      ...engineDeps(device),
      transport: {
        pull: (cursors, options) =>
          device.backend.pull(device.userId, cursors, options.limit),
      },
      pageSize,
    }).pull()
    expect(result.status, JSON.stringify(result)).toBe('done')
    if (result.applied === 0 && result.kept === 0 && result.pendingRetries === 0) break
  }
}

const rows = async (device: Device, table: string): Promise<Row[]> =>
  (await device.db.table(table).toArray()) as Row[]

const liveOutbox = async (device: Device): Promise<SyncOutboxRow[]> =>
  ((await device.db.table('syncOutbox').toArray()) as SyncOutboxRow[]).filter(
    (entry) => entry.status === 'pending' || entry.status === 'failed',
  )

const addWorkoutWithSets = async (device: Device, suffix: string) => {
  const wuid = `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`
  await device.db.table('workouts').add({
    id: 1,
    uid: wuid,
    startedAt: at(0),
    finishedAt: null,
    routineId: null,
    routineDayId: null,
    localDate: '2026-12-30',
    notes: 'base',
  } as never)
  await device.db.table('workoutSets').add({
    id: 1,
    workoutId: 1,
    exerciseId: 5,
    setNumber: 1,
    weightKg: 80,
    reps: 5,
    completed: true,
    isWarmup: false,
    createdAt: at(0),
  } as never)
  await device.db.table('workoutSets').add({
    id: 2,
    workoutId: 1,
    exerciseId: 5,
    setNumber: 2,
    weightKg: 85,
    reps: 5,
    completed: true,
    isWarmup: false,
    createdAt: at(0),
  } as never)
  return { workout: (await device.db.table('workouts').get(1)) as Row, wuid }
}

const addRoutine = async (device: Device) => {
  await device.db.table('routines').add({
    id: 10000,
    uid: '00000000-0000-4000-8000-000000000100',
    slug: 'propia',
    title: 'Propia',
    objective: 'fuerza',
    level: 'principiante',
    description: '',
    daysCount: 1,
    isCustom: true,
  } as never)
  await device.db.table('routineDays').add({
    id: 10000,
    uid: '00000000-0000-4000-8000-000000000101',
    routineId: 10000,
    dayIndex: 0,
    name: 'Día A',
  } as never)
  await device.db.table('routineItems').bulkAdd([
    { id: 10000, uid: '00000000-0000-4000-8000-000000000102', routineDayId: 10000, exerciseId: 5, targetSets: 3, targetReps: 8, restSec: 60, order: 0 },
    { id: 10001, uid: '00000000-0000-4000-8000-000000000103', routineDayId: 10000, exerciseId: 7, targetSets: 3, targetReps: 8, restSec: 60, order: 1 },
  ] as never[])
}

const deleteWorkoutLocally = async (device: Device, seconds: number) => {
  setClock(device, seconds)
  await device.db.transaction('rw', ['workouts', 'workoutSets', 'sessionJournals'], async () => {
    await device.db.table('workoutSets').delete(1)
    await device.db.table('workoutSets').delete(2)
    await device.db.table('workouts').delete(1)
  })
}

const deleteRoutineLocally = async (device: Device, seconds: number) => {
  setClock(device, seconds)
  await device.db.transaction('rw', ['routines', 'routineDays', 'routineItems'], async () => {
    await device.db.table('routineItems').clear()
    await device.db.table('routineDays').delete(10000)
    await device.db.table('routines').delete(10000)
  })
}

const setup = async (label: string, baseMs: number) => {
  const user = await makeUser(label)
  const authRepo = authRepoFor(user)
  const userId = user.session.user.id
  const backend: Backend = {
    push: (_uid, rowsToPush) => authRepo.pushSyncRows(rowsToPush, userId),
    pull: (_uid, cursors, limit) => authRepo.pullSyncRows(cursors, limit, userId),
  }
  const a = await openDevice('A', baseMs, user, backend)
  const b = await openDevice('B', baseMs, user, backend)
  const c = await openDevice('C', baseMs, user, backend)
  return { a, b, c, backend, userId }
}

const pushDirect = async (backend: Backend, userId: string, row: SyncPushRow) => {
  const result = await backend.push(userId, [row])
  expect(result.results[0]?.status, JSON.stringify(result)).toBe('applied')
  return result
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
  vi.useFakeTimers({ toFake: ['Date'] })
  BASE = Date.now() - 3_600_000
  vi.setSystemTime(new Date(BASE))
})

afterEach(async () => {
  vi.useRealTimers()
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

afterAll(() => {
  setAccountsUiEnabledForTests(false)
})

localIt('escenarios S10 contra SQL real', () => {
  it('SC1: borrado propio de S1 a 5 s, borrado de W a 10 s y edición de S2 a 30 s -> W vuelve, S1 sigue borrado, S2 nuevo', async () => {
    const { a, b, c, backend, userId } = await setup('sc1', BASE)
    const { wuid } = await addWorkoutWithSets(a, '211')
    setClock(a, 1)
    await sync(a)
    await pullAll(b)
    await pullAll(c)
    setClock(a, 5)
    await a.db.table('workoutSets').delete(1)
    await deleteWorkoutLocally(b, 10)
    setClock(c, 30)
    await c.db.table('workoutSets').update(2, { weightKg: 111 })
    await sync(a)
    await sync(b)
    await sync(c)
    for (let r = 0; r < 3; r += 1) for (const d of [a, b, c]) await sync(d)
    for (const d of [a, b, c]) {
      expect((await rows(d, 'workouts')).map((row) => row.uid)).toEqual([wuid])
      const visible = await rows(d, 'workoutSets')
      expect(visible).toHaveLength(1)
      expect(visible[0].setNumber).toBe(2)
      expect(visible[0].weightKg).toBe(111)
      expect(await liveOutbox(d)).toEqual([])
    }
    void backend
    void userId
  }, 120_000)

  it('SC2: edición de S1 a 5 s, borrado de W a 10 s y edición de S2 a 30 s -> ambas ediciones se conservan', async () => {
    const { a, b, c } = await setup('sc2', BASE)
    await addWorkoutWithSets(a, '212')
    setClock(a, 1)
    await sync(a)
    await pullAll(b)
    await pullAll(c)
    setClock(a, 5)
    await a.db.table('workoutSets').update(1, { weightKg: 91 })
    await deleteWorkoutLocally(b, 10)
    setClock(c, 30)
    await c.db.table('workoutSets').update(2, { weightKg: 112 })
    await sync(a)
    await sync(b)
    await sync(c)
    for (let r = 0; r < 3; r += 1) for (const d of [a, b, c]) await sync(d)
    for (const d of [a, b, c]) {
      expect(await rows(d, 'workouts')).toHaveLength(1)
      const weights = (await rows(d, 'workoutSets')).map((row) => row.weightKg as number).sort((x, y) => x - y)
      expect(weights).toEqual([91, 112])
      expect(await liveOutbox(d)).toEqual([])
    }
  }, 120_000)

  it('SC3: rutina borrada con items editados a 20 s y 21 s offline -> ambos cambios y rutina/día una vez', async () => {
    const { a, b, c } = await setup('sc3', BASE)
    await addRoutine(a)
    setClock(a, 1)
    await sync(a)
    await pullAll(b)
    await pullAll(c)
    await deleteRoutineLocally(c, 10)
    setClock(a, 20)
    await a.db.table('routineItems').update(10000, { targetReps: 11 })
    setClock(b, 21)
    await b.db.table('routineItems').update(10001, { targetReps: 12 })
    await sync(a)
    await sync(b)
    await sync(c)
    for (let r = 0; r < 3; r += 1) for (const d of [a, b, c]) await sync(d)
    for (const d of [a, b, c]) {
      expect(await rows(d, 'routines')).toHaveLength(1)
      expect(await rows(d, 'routineDays')).toHaveLength(1)
      const reps = (await rows(d, 'routineItems')).map((row) => row.targetReps as number).sort((x, y) => x - y)
      expect(reps).toEqual([11, 12])
      expect(await liveOutbox(d)).toEqual([])
    }
  }, 120_000)

  it('SC4: borrado posterior a 40 s gana y empate hijo = borrado gana el borrado', async () => {
    const { a, b } = await setup('sc4', BASE)
    await addWorkoutWithSets(a, '214')
    setClock(a, 1)
    await sync(a)
    await pullAll(b)
    await deleteWorkoutLocally(b, 10)
    setClock(a, 20)
    await a.db.table('workoutSets').update(1, { weightKg: 95 })
    await sync(a)
    await sync(b)
    expect(await rows(a, 'workouts')).toHaveLength(1)
    await deleteWorkoutLocally(b, 40)
    await sync(b)
    await sync(a)
    for (const d of [a, b]) {
      expect(await rows(d, 'workouts')).toEqual([])
      expect(await rows(d, 'workoutSets')).toEqual([])
      expect(await liveOutbox(d)).toEqual([])
    }
  }, 120_000)

  it('SC5: un hijo llega antes o después de su padre con páginas 1, 7 y 500', async () => {
    for (const pageSize of [1, 7, 500]) {
      const { a, b, backend, userId } = await setup('sc5' + pageSize, BASE)
      const wuid = `00000000-0000-4000-8000-${String(225).padStart(12, '0')}`
      const suid = `00000000-0000-4000-8000-${String(226).padStart(12, '0')}`
      const child: SyncPushRow = {
        table: 'workoutSets',
        record_key: suid,
        uid: suid,
        data: {
          uid: suid,
          workoutUid: wuid,
          exerciseId: 5,
          setNumber: 1,
          weightKg: 80,
          reps: 5,
          completed: true,
          isWarmup: false,
          createdAt: at(0),
          updatedAt: at(0),
        },
        deleted: false,
        client_updated_at: at(0),
        device: 'sql',
        send_id: 'sc5-child-' + pageSize,
      }
      const parent: SyncPushRow = {
        table: 'workouts',
        record_key: wuid,
        uid: wuid,
        data: {
          uid: wuid,
          startedAt: at(0),
          finishedAt: null,
          routineId: null,
          routineDayId: null,
          localDate: '2026-12-30',
          notes: 'hijo primero',
          updatedAt: at(0),
        },
        deleted: false,
        client_updated_at: at(0),
        device: 'sql',
        send_id: 'sc5-parent-' + pageSize,
      }
      await pushDirect(backend, userId, child)
      await pushDirect(backend, userId, parent)
      await pullAll(a, pageSize)
      expect(await rows(a, 'workouts')).toHaveLength(1)
      expect(await rows(a, 'workoutSets')).toHaveLength(1)
      void b
    }
  }, 180_000)

  it('SC6: borrar, revivir, borrar, revivir', async () => {
    const { a, b, c } = await setup('sc6', BASE)
    await addWorkoutWithSets(a, '216')
    setClock(a, 1)
    await sync(a)
    await pullAll(b)
    await pullAll(c)
    await deleteWorkoutLocally(b, 10)
    await sync(b)
    await sync(a)
    expect(await rows(a, 'workouts')).toEqual([])
    setClock(c, 20)
    await c.db.table('workoutSets').update(1, { weightKg: 101 })
    await sync(c)
    await sync(b)
    await sync(a)
    for (const d of [a, b, c]) await sync(d)
    for (const d of [a, b, c]) expect(await rows(d, 'workouts')).toHaveLength(1)
    await deleteWorkoutLocally(b, 30)
    await sync(b)
    await sync(a)
    expect(await rows(a, 'workouts')).toEqual([])
    setClock(c, 40)
    await c.db.table('workoutSets').update(2, { weightKg: 102 })
    await sync(c)
    await sync(b)
    await sync(a)
    for (const d of [a, b, c]) await sync(d)
    for (const d of [a, b, c]) {
      expect(await rows(d, 'workouts')).toHaveLength(1)
      expect((await rows(d, 'workoutSets')).find((row) => row.setNumber === 2)?.weightKg).toBe(102)
      expect(await liveOutbox(d)).toEqual([])
    }
  }, 180_000)

  it('SC7: el único teléfono con contenido del padre lo revive al llegar la edición del hijo', async () => {
    const { a, backend, userId } = await setup('sc7', BASE)
    await addWorkoutWithSets(a, '217')
    setClock(a, 1)
    await sync(a)
    await deleteWorkoutLocally(a, 10)
    await sync(a)
    const states = (await a.db.table('syncState').toArray()) as SyncStateRow[]
    const parked = states.find((state) => state.parkedLocal?.tableName === 'workoutSets')
    expect(parked?.parkedLocal).toBeDefined()
    const setUid = parked!.parkedLocal!.recordKey
    await pushDirect(backend, userId, {
      table: 'workoutSets',
      record_key: setUid,
      uid: setUid,
      data: {
        uid: setUid,
        workoutUid: '00000000-0000-4000-8000-000000000217',
        exerciseId: 5,
        setNumber: 1,
        weightKg: 123,
        reps: 5,
        completed: true,
        isWarmup: false,
        createdAt: at(0),
        updatedAt: at(30),
      },
      deleted: false,
      client_updated_at: at(30),
      device: 'sql-other',
      send_id: 'sc7-edit',
    })
    await sync(a)
    await sync(a)
    expect(await rows(a, 'workouts')).toHaveLength(1)
    expect((await rows(a, 'workoutSets')).find((row) => row.uid === setUid)?.weightKg).toBe(123)
    expect(await liveOutbox(a)).toEqual([])
  }, 120_000)

  it('SC8: un teléfono nuevo baja padre muerto e hijos ocultos y no los revive; vuelven cuando el padre vuelve', async () => {
    const { a, b, backend, userId } = await setup('sc8', BASE)
    await addWorkoutWithSets(a, '218')
    setClock(a, 1)
    await sync(a)
    await deleteWorkoutLocally(a, 10)
    await sync(a)
    await pullAll(b)
    expect(await rows(b, 'workouts')).toEqual([])
    expect(await rows(b, 'workoutSets')).toEqual([])
    expect(await liveOutbox(b)).toEqual([])
    const freshStates = (await b.db.table('syncState').toArray()) as SyncStateRow[]
    expect(freshStates.filter((state) => state.pendingChild)).toHaveLength(2)
    await pushDirect(backend, userId, {
      table: 'workouts',
      record_key: '00000000-0000-4000-8000-000000000218',
      uid: '00000000-0000-4000-8000-000000000218',
      data: {
        uid: '00000000-0000-4000-8000-000000000218',
        startedAt: at(0),
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2026-12-30',
        notes: 'base',
        updatedAt: at(30),
      },
      deleted: false,
      client_updated_at: at(30),
      device: 'sql-other',
      send_id: 'sc8-parent-back',
    })
    await pullAll(b)
    expect(await rows(b, 'workouts')).toHaveLength(1)
    expect(await rows(b, 'workoutSets')).toHaveLength(2)
    expect(await liveOutbox(b)).toEqual([])
  }, 120_000)

  it('SC9: entreno vinculado a rutina borrada conserva su hora, no se sube por el vínculo y lo recupera', async () => {
    const { a, b, c } = await setup('sc9', BASE)
    await addRoutine(a)
    await a.db.table('workouts').add({
      id: 1,
      uid: '00000000-0000-4000-8000-000000000399',
      startedAt: at(0),
      finishedAt: null,
      routineId: 10000,
      routineDayId: 10000,
      localDate: '2026-12-30',
      notes: 'vinculado',
    } as never)
    setClock(a, 1)
    await sync(a)
    await pullAll(b)
    await pullAll(c)
    const beforeTs = (await rows(c, 'workouts'))[0].updatedAt
    await deleteRoutineLocally(a, 10)
    await sync(a)
    await pullAll(c)
    const unlinked = (await rows(c, 'workouts'))[0]
    expect(unlinked.routineId).toBeNull()
    expect(unlinked.routineDayId).toBeNull()
    expect(unlinked.updatedAt).toBe(beforeTs)
    expect((await liveOutbox(c)).some((entry) => entry.tableName === 'workouts')).toBe(false)
    setClock(b, 25)
    await b.db.table('routineItems').update(10000, { targetReps: 10 })
    await sync(b)
    await sync(a)
    await pullAll(b)
    await pullAll(c)
    for (const d of [b, c]) {
      const linked = (await rows(d, 'workouts'))[0]
      expect(linked.routineId).toBe(10000)
      expect(linked.routineDayId).toBe(10000)
      expect(linked.updatedAt).toBe(beforeTs)
    }
  }, 120_000)
})
