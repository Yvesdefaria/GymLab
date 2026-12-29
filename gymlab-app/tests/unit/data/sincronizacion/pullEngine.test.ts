// Propósito: Motor de bajada U5 contra el servidor falso: descarga completa, conflictos C7 con outbox viva, empates, tombstones, remapeos de FK/catálogo/alimentos/snapshots, cursores por tabla, padres ausentes, filas dañadas, índices únicos, borrado de padre con hijos locales, recreación, página repetida y PRs derivados.
// Cubre: F150 U5 (S5, diseño §2.4, §3.5, §4.4, §5, §8 fila U5 y S8) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullEngine.test.ts
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import type {
  SyncOutboxRow,
  SyncPullRetryState,
  SyncStateRow,
  SyncPushRow,
} from '@/domain/sync'
import { createPullEngine, type PullEngineDeps } from '@/data/sync/pull'
import type { SyncPullRow } from '@/domain/syncPull'
import { closeOpened, openDbWithHooks } from '../../../helpers/sincronizacion/syncDb'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'

const ACCOUNT_A = 'a1b2c3d4-1111-4222-8333-444444444444'
const SESSION_A = {
  userId: ACCOUNT_A,
  email: 'pull@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}
const SERVER_NOW = new Date('2026-12-30T12:00:00.000Z')
const ENGINE_NOW = new Date('2026-12-30T12:01:00.000Z')
const T0 = '2026-12-01T10:00:00.000Z'
const T1 = '2026-12-02T10:00:00.000Z'

let counter = 0
const nextUid = (): string => {
  counter += 1
  return `0193b0c4-7a11-7c3e-9a10-${String(counter).padStart(12, '0')}`
}

type Row = Record<string, unknown>

const server = (): FakeSyncServer => new FakeSyncServer({ now: () => SERVER_NOW })
const openAccount = () => openDbWithHooks(dbNameFor(ACCOUNT_A))

const pushRemote = (srv: FakeSyncServer, rows: SyncPushRow[]): void => {
  const result = srv.push(ACCOUNT_A, rows)
  for (const row of result.results) {
    expect(row.status, JSON.stringify(result.results)).toBe('applied')
  }
}

const transportFor = (srv: FakeSyncServer, userId = ACCOUNT_A) => ({
  async pull(cursors: Record<string, number>, options: { limit: number }) {
    return srv.pull(userId, cursors, options.limit)
  },
})

const pullTo = (srv: FakeSyncServer, extra: Partial<PullEngineDeps> = {}) => {
  const db = extra.db!
  return createPullEngine({
    db,
    transport: transportFor(srv),
    getSession: async () => SESSION_A,
    isSessionValid: () => true,
    isActiveWorkout: () => false,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    accountsEnabled: () => true,
    now: () => ENGINE_NOW,
    ownerId: 'pull-tab',
    ...extra,
  })
}

const makeWire = (
  table: string,
  recordKey: string,
  data: Row,
  over: Partial<SyncPushRow> = {},
): SyncPushRow => ({
  table,
  record_key: recordKey,
  data,
  deleted: false,
  client_updated_at: T0,
  device: 'remoto',
  send_id: randomUUID(),
  ...over,
})

const workoutWire = (
  uid: string,
  over: Partial<SyncPushRow> = {},
  data: Row = {},
): SyncPushRow =>
  makeWire(
    'workouts',
    uid,
    {
      uid,
      startedAt: T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'remoto',
      updatedAt: T0,
      ...data,
    },
    { uid, ...over },
  )

const setWire = (
  uid: string,
  workoutUid: string,
  exerciseId: number,
  over: Partial<SyncPushRow> = {},
  data: Row = {},
): SyncPushRow =>
  makeWire(
    'workoutSets',
    uid,
    {
      uid,
      workoutUid,
      exerciseId,
      setNumber: 1,
      weightKg: 80,
      reps: 5,
      completed: true,
      isWarmup: false,
      createdAt: T0,
      updatedAt: T0,
      ...data,
    },
    { uid, ...over },
  )

const weightWire = (localDate: string, weightKg: number, over: Partial<SyncPushRow> = {}): SyncPushRow =>
  makeWire('bodyWeight', localDate, {
    localDate,
    weightKg,
    note: '',
    createdAt: T0,
    updatedAt: T0,
  }, over)

const outboxRows = async (db: GymLabDB): Promise<SyncOutboxRow[]> =>
  (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
const retryRows = async (db: GymLabDB): Promise<SyncPullRetryState[]> =>
  ((await db.table('syncState').toArray()) as SyncStateRow[])
    .map((row) => row.pullRetry)
    .filter((retry): retry is SyncPullRetryState => Boolean(retry))

const rowsOf = async (db: GymLabDB, table: string): Promise<Row[]> =>
  (await db.table(table).toArray()) as Row[]

const cursorOf = async (db: GymLabDB, table: string): Promise<number> =>
  ((await db.table('syncCursors').get(table)) as { revision: number } | undefined)?.revision ?? 0

const seedLocal = async (db: GymLabDB, table: string, rows: Row[]): Promise<void> => {
  const { markRestoreTransaction } = await import('@/data/repositories/dexie/syncHooks')
  await db.transaction('rw', [table, 'syncOutbox', 'syncTombstones'], async (tx) => {
    markRestoreTransaction(tx)
    for (const row of rows) await db.table(table).put(row)
  })
  await db.table('syncOutbox').clear()
  await db.table('syncTombstones').clear()
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('pull sobre base vacía: descarga completa', () => {
  it('restaura todas las identidades, referencias, meta, singletons y claims sin encolar nada', async () => {
    const db = await openAccount()
    await seedLocal(db, 'exercises', [
      { id: 5, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
      { id: 7, slug: 'sentadilla', name: 'Sentadilla', muscleGroup: 'piernas', equipment: ['barra'], instructions: '' },
    ])
    await seedLocal(db, 'routines', [
      { id: 1, slug: 'full-body', title: 'Full body', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: false },
    ])
    await seedLocal(db, 'routineDays', [
      { id: 10, routineId: 1, dayIndex: 0, name: 'Día A' },
    ])
    await seedLocal(db, 'supplements', [
      { id: 3, uid: '0193b0c4-7a11-7c3e-9a10-000000000003', name: 'Creatina monohidratada', dose: '5g', frequency: 'diario', active: false, createdAt: T0, updatedAt: T0 },
    ])

    const srv = server()
    const rUid = nextUid()
    const rdUid = nextUid()
    const riUid = nextUid()
    const riCatUid = nextUid()
    const foodUid = nextUid()
    const mealUid = nextUid()
    const wUid = nextUid()
    const wCatUid = nextUid()
    const setUid = nextUid()
    const journalUid = nextUid()
    const planUid = nextUid()
    const claimKey = 'primer-ano:once'
    const benchUid = nextUid()
    const tplUid = nextUid()
    pushRemote(srv, [
      makeWire('profile', '1', { displayName: 'Ana', weeklyGoal: 4, createdAt: T0, updatedAt: T0 }),
      makeWire('routines', rUid, {
        uid: rUid, slug: 'mia', title: 'Mía', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: true, createdAt: T0, updatedAt: T0,
      }, { uid: rUid }),
      makeWire('routineDays', rdUid, { uid: rdUid, routineUid: rUid, dayIndex: 0, name: 'D1', updatedAt: T0 }, { uid: rdUid }),
      makeWire('routineItems', riUid, {
        uid: riUid, routineDayUid: rdUid, exerciseId: 999, exerciseSlug: 'sentadilla', targetSets: 3, targetReps: 8, restSec: 60, order: 0, updatedAt: T0,
      }, { uid: riUid }),
      makeWire('routineItems', riCatUid, {
        uid: riCatUid, routineSlug: 'full-body', dayIndex: 0, exerciseId: 999, exerciseSlug: 'press-banca', targetSets: 2, targetReps: 10, restSec: 45, order: 9, updatedAt: T0,
      }, { uid: riCatUid }),
      makeWire('foods', foodUid, {
        uid: foodUid, name: 'Mi bowl', foodKey: 'mi-bowl', kcal: 300, proteinG: 20, carbsG: 30, fatG: 10, category: 'otro', updatedAt: T0,
      }, { uid: foodUid }),
      makeWire('mealEntries', mealUid, {
        uid: mealUid, localDate: '2026-12-01', mealType: 'lunch', createdAt: T0, updatedAt: T0,
        items: [
          { foodKey: 'mi-bowl', foodId: 999, grams: 200, kcal: 600, proteinG: 40, carbsG: 60, fatG: 20 },
          { foodKey: 'chickenBreast', foodId: 999, grams: 100, kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6 },
        ],
      }, { uid: mealUid }),
      workoutWire(wUid, { uid: wUid }, {
        routineUid: rUid,
        routineDayUid: rdUid,
        routineId: 12345,
        routineDayId: 54321,
        muscleSnapshot: { 999: { pecho: 1 } },
        planSnapshot: { 999: { sets: 3, reps: 8 } },
        snapshotExerciseSlugs: { 999: 'press-banca' },
      }),
      workoutWire(wCatUid, { uid: wCatUid, client_updated_at: T0 }, {
        routineSlug: 'full-body', dayIndex: 0, routineId: 555, routineDayId: 666, notes: 'cat',
      }),
      setWire(setUid, wUid, 999, { uid: setUid }, { weightKg: 100, reps: 5, exerciseSlug: 'sentadilla' }),
      makeWire('sessionJournals', journalUid, {
        uid: journalUid, workoutUid: wUid, energy: 4, sleep: 3, mood: 4, soreness: 2, createdAt: T0, updatedAt: T0,
      }, { uid: journalUid }),
      weightWire('2026-12-01', 78.4),
      makeWire('bodyMeasurements', '2026-12-01', { localDate: '2026-12-01', values: { cintura: 80 }, createdAt: T0, updatedAt: T0 }),
      makeWire('skinfolds', '2026-12-01', { localDate: '2026-12-01', sex: 'male', age: 30, weightKg: 78, sites: { abdominal: 10 }, createdAt: T0, updatedAt: T0 }),
      makeWire('dailySteps', '2026-12-01', { localDate: '2026-12-01', steps: 8000, distanceKm: 5, calories: 300, source: 'manual', updatedAt: T0 }),
      makeWire('benchmarkResults', benchUid, { uid: benchUid, exercise: 'sentadilla', weightKg: 100, reps: 5, e1rm: 116, testedAt: T0, updatedAt: T0 }, { uid: benchUid }),
      makeWire('periodizationPlans', planUid, { uid: planUid, name: 'Plan', startDate: '2026-12-01', mesocycles: [], createdAt: T0, updatedAt: T0 }, { uid: planUid }),
      makeWire('workoutTemplates', tplUid, { uid: tplUid, name: 'Tpl', description: '', category: 'express', totalMinutes: 10, exercises: [], isBuiltIn: false, createdAt: T0, updatedAt: T0 }, { uid: tplUid }),
      makeWire('supplements', 'seed:creatina-monohidratada', {
        name: 'Creatina monohidratada', dose: '5g', frequency: 'diario', active: true, createdAt: T0, updatedAt: T1,
      }),
      makeWire('achievementClaims', claimKey, {
        uid: nextUid(), achievementId: 'primer-ano', claimKey, cycleKey: 'once', earnedLocalDate: '2026-12-01', criteriaVersion: 'v1', createdAt: T0, updatedAt: T0,
      }),
      makeWire('exerciseNotes', 'ex:5', { exerciseId: 5, exerciseSlug: 'press-banca', note: 'codos', updatedAt: T0 }),
      makeWire('meta', 'profileName', { key: 'profileName', value: 'Ana', updatedAt: T0 }),
      makeWire('meta', 'stepsGoal', { key: 'stepsGoal', value: '9000', updatedAt: T0 }),
      makeWire('activeProgram', '1', { routineUid: rUid, startDate: '2026-12-01', weekdays: [1, 3, 5], createdAt: T0, updatedAt: T0 }),
    ])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(result.applied).toBeGreaterThan(20)
    expect(result.pendingRetries).toBe(0)

    const routines = await rowsOf(db, 'routines')
    const custom = routines.find((row) => row.uid === rUid)!
    expect(custom.isCustom).toBe(true)
    expect(typeof custom.id).toBe('number')
    expect(custom.id as number).toBeGreaterThanOrEqual(10000)
    const days = await rowsOf(db, 'routineDays')
    const customDay = days.find((row) => row.uid === rdUid)!
    expect(customDay.routineId).toBe(custom.id)
    expect(customDay.id as number).toBeGreaterThanOrEqual(10000)
    const items = await rowsOf(db, 'routineItems')
    expect(items.find((row) => row.uid === riUid)).toMatchObject({
      routineDayId: customDay.id,
      exerciseId: 7,
    })
    const catItem = items.find((row) => row.uid === riCatUid)!
    expect(catItem.routineDayId).toBe(10)
    expect(catItem.exerciseId).toBe(5)

    const meals = await rowsOf(db, 'mealEntries')
    const itemsMeal = meals[0].items as Row[]
    const foods = await rowsOf(db, 'foods')
    expect(itemsMeal[0].foodId).toBe(foods.find((f) => f.foodKey === 'mi-bowl')!.id)
    expect(itemsMeal[1].foodId).toBe(1)

    const workouts = await rowsOf(db, 'workouts')
    const w = workouts.find((row) => row.uid === wUid)!
    expect(w.routineId).toBe(custom.id)
    expect(w.routineDayId).toBe(customDay.id)
    expect(w.muscleSnapshot).toEqual({ 5: { pecho: 1 } })
    expect(w.planSnapshot).toEqual({ 5: { sets: 3, reps: 8 } })
    expect(w).not.toHaveProperty('snapshotExerciseSlugs')
    const wCat = workouts.find((row) => row.uid === wCatUid)!
    expect(wCat.routineId).toBe(1)
    expect(wCat.routineDayId).toBe(10)

    const sets = await rowsOf(db, 'workoutSets')
    expect(sets[0]).toMatchObject({ workoutId: w.id, exerciseId: 7 })
    expect(sets[0]).not.toHaveProperty('workoutUid')
    const journals = await rowsOf(db, 'sessionJournals')
    expect(journals[0].workoutId).toBe(w.id)

    const profile = (await db.table('profile').get(1)) as Row
    expect(profile).toMatchObject({ id: 1, displayName: 'Ana', weeklyGoal: 4 })
    expect(typeof profile.uid).toBe('string')
    expect(typeof profile.userId).toBe('string')
    const program = (await db.table('activeProgram').get(1)) as Row
    expect(program.routineId).toBe(custom.id)
    expect(program.weekdays).toEqual([1, 3, 5])

    const meta = await rowsOf(db, 'meta')
    expect(meta.find((row) => row.key === 'profileName')).toMatchObject({ value: 'Ana' })
    expect(meta.find((row) => row.key === 'stepsGoal')).toMatchObject({ value: '9000' })
    const claims = await rowsOf(db, 'achievementClaims')
    expect(claims).toHaveLength(1)
    expect(claims[0].claimKey).toBe(claimKey)
    const notes = await rowsOf(db, 'exerciseNotes')
    expect(notes).toEqual([expect.objectContaining({ exerciseId: 5, note: 'codos' })])

    const seedSupplements = (await rowsOf(db, 'supplements')).filter((row) => row.name === 'Creatina monohidratada')
    expect(seedSupplements).toHaveLength(1)
    expect(seedSupplements[0]).toMatchObject({ id: 3, active: true })

    const prs = await rowsOf(db, 'prs')
    expect(prs.some((pr) => pr.exerciseId === 7 && pr.weightKg === 100 && pr.reps === 5)).toBe(true)

    expect(await outboxRows(db)).toEqual([])
    expect(await retryRows(db)).toEqual([])
    expect(await cursorOf(db, 'workouts')).toBeGreaterThan(0)
  })

  it('ignora claves de meta no sincronizadas y las deja en reintento visible sin tocar device meta', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    pushRemote(srv, [workoutWire(wUid, { uid: wUid })])
    const transport = {
      async pull(_cursors: Record<string, number>, options: { limit: number }) {
        return [
          ...srv.pull(ACCOUNT_A, {}, options.limit),
          {
            table_name: 'meta',
            record_key: 'theme',
            uid: null,
            data: { key: 'theme', value: 'day', updatedAt: T0 },
            deleted: false,
            deleted_at: null,
            client_updated_at: T0,
            server_updated_at: T0,
            revision: 999999,
          } satisfies SyncPullRow,
        ]
      },
    }
    const result = await pullTo(srv, { db, transport }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect((await db.table('meta').get('theme'))).toBeUndefined()
    const retries = await retryRows(db)
    expect(retries).toHaveLength(1)
    expect(retries[0]).toMatchObject({ tableName: 'meta', recordKey: 'theme', reason: 'unknown_meta_key', kind: 'blocked' })
    expect(await cursorOf(db, 'workouts')).toBeGreaterThan(0)
  })
})
