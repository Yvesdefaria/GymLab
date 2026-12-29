// Propósito: Motor de subida U4 completo contra un servidor falso con el contrato SQL: applied/stale/rejected, orden padre→hijo, red y reintentos acotados, 401, 413, cuota, guards, reloj atrasado, referencias resolubles, campos no sincronizables y carreras de edición, borrado, dos pestañas, cierre, cuenta y padre rechazado.
// Cubre: F150 U4 (S4, diseño §2.4, §3.4, §4.3, §4.5, §8 fila U4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pushEngine.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import { setUserDataReadOnly } from '@/data/readOnlyGuard'
import { beginRestoreActivity, endRestoreActivity } from '@/data/repositories/dexie/syncMarks'
import { isLiveOutboxStatus, type SyncOutboxRow, type SyncPushRow, type SyncPushTransport } from '@/domain/sync'
import { SyncPushTransportError } from '@/domain/sync'
import { createPushEngine, type PushEngineDeps } from '@/data/sync/push'
import { closeOpened, openDbWithHooks, openAnonDb } from '../../../helpers/sincronizacion/syncDb'
import { FakeSyncServer, createFakeSyncTransport } from '../../../helpers/sincronizacion/fakeSyncServer'

const ACCOUNT_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACCOUNT_B = '11111111-2222-4333-8444-555555555555'
const SESSION_A = {
  userId: ACCOUNT_A,
  email: 'a@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}
const SESSION_B = { ...SESSION_A, userId: ACCOUNT_B }
const T0 = new Date('2026-12-22T10:00:00.000Z')

const uid = (n: number): string =>
  `0193b0c4-7a11-7c3e-9a10-${String(n).padStart(12, '0')}`
const OLD = '2025-01-01T08:00:00.000Z'

type Row = Record<string, unknown>

const openAccount = (accountId = ACCOUNT_A): Promise<GymLabDB> =>
  openDbWithHooks(dbNameFor(accountId))

const makeEngine = (
  db: GymLabDB,
  transport: SyncPushTransport,
  overrides: Partial<PushEngineDeps> = {},
) =>
  createPushEngine({
    db,
    transport,
    getSession: async () => SESSION_A,
    isSessionValid: () => true,
    isActiveWorkout: () => false,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    accountsEnabled: () => true,
    now: () => T0,
    ownerId: 'tab-a',
    jitterMs: () => 0,
    ...overrides,
  })

const outboxRows = async (db: GymLabDB): Promise<SyncOutboxRow[]> =>
  (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]

const addWorkout = (db: GymLabDB, id: number, over: Row = {}) =>
  db.table('workouts').add({
    id,
    uid: uid(100 + id),
    startedAt: OLD,
    finishedAt: null,
    routineId: null,
    routineDayId: null,
    localDate: `2026-12-${String(id).padStart(2, '0')}`,
    notes: `w${id}`,
    ...over,
  } as never)

const allPayloadText = (calls: Array<{ rows: SyncPushRow[] }>): string =>
  JSON.stringify(calls.map((call) => call.rows))

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
  vi.restoreAllMocks()
})

describe('respuestas por fila: applied, stale y rejected', () => {
  it('marca sent applied y stale, y failed el rechazo sin frenar al resto', async () => {
    const db = await openAccount()
    await addWorkout(db, 1, { notes: 'aplicado' })
    await db.table('bodyWeight').add({
      id: 1,
      uid: uid(201),
      localDate: '2026-12-20',
      weightKg: 80,
      createdAt: OLD,
    })
    await addWorkout(db, 2, { uid: uid(202), notes: 'x'.repeat(70_000) })
    const server = new FakeSyncServer({ now: () => new Date('2099-01-01T00:00:00.000Z') })
    // El servidor ya tiene una versión más nueva de bodyWeight: la local debe quedar stale.
    await server.push(ACCOUNT_A, [
      {
        table: 'bodyWeight',
        record_key: '2026-12-20',
        uid: uid(201),
        data: { localDate: '2026-12-20', weightKg: 81, uid: uid(201) },
        deleted: false,
        client_updated_at: '2098-01-01T00:00:00.000Z',
        send_id: 'seed-b',
      },
    ])
    const transport = createFakeSyncTransport(server)
    const conflicts: string[] = []
    const engine = makeEngine(db, transport, {
      onConflict: (info) => conflicts.push(`${info.tableName}:${info.recordKey}`),
    })

    const result = await engine.push()

    expect(result.status).toBe('done')
    expect(result.pushed).toBe(2)
    expect(result.failed).toBe(1)
    const entries = await outboxRows(db)
    expect(entries.find((e) => e.tableName === 'workouts' && e.recordKey === uid(101))?.status).toBe('sent')
    expect(entries.find((e) => e.tableName === 'bodyWeight')?.status).toBe('sent')
    const rejected = entries.find((e) => e.tableName === 'workouts' && e.recordKey === uid(202))
    expect(rejected).toMatchObject({ status: 'failed', lastError: 'invalid_data' })
    expect(conflicts).toEqual([`bodyWeight:2026-12-20`])
  })

  it('un reintento idéntico (stale) queda sent sin duplicar en el servidor', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const engine = makeEngine(db, transport)
    await engine.push()
    const [entry] = await outboxRows(db)
    const firstCall = transport.calls[0].rows
    const replay = await server.push(ACCOUNT_A, firstCall)
    expect(replay.results).toEqual([{ index: 1, status: 'stale' }])
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(1)
    expect(entry.status).toBe('sent')
  })
})

describe('identidad de envío (D1) y límites del servidor', () => {
  it('cada envío lleva send_id persistido, el reintento reutiliza el id y una edición nueva estrena id', async () => {
    const db = await openAccount()
    await addWorkout(db, 1, { notes: 'v1' })
    const server = new FakeSyncServer()
    server.failNetworkAfterNextPush = true
    const transport = createFakeSyncTransport(server)
    let now = T0
    const engine = makeEngine(db, transport, { now: () => now })
    const first = await engine.push()
    expect(first.status).toBe('offline')
    const firstRow = transport.calls[0].rows[0] as unknown as { send_id?: unknown }
    expect(typeof firstRow.send_id).toBe('string')
    expect((firstRow.send_id as string).length).toBeGreaterThan(0)
    let [entry] = await outboxRows(db)
    expect((entry as { sendId?: string }).sendId).toBe(firstRow.send_id)
    now = new Date(Date.parse(entry.nextAttemptAt!) + 1)
    const second = await engine.push()
    expect(second.status).toBe('done')
    const secondRow = transport.calls[1].rows[0] as unknown as { send_id?: unknown }
    expect(secondRow.send_id).toBe(firstRow.send_id)
    await new Promise((resolve) => setTimeout(resolve, 2))
    await db.table('workouts').update(1, { notes: 'v2' })
    const third = await makeEngine(db, transport, { now: () => new Date(now.getTime() + 5000) }).push()
    expect(third.status).toBe('done')
    const thirdRow = transport.calls[2].rows[0] as unknown as { send_id?: unknown }
    expect(typeof thirdRow.send_id).toBe('string')
    expect(thirdRow.send_id).not.toBe(firstRow.send_id)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(1)
    expect(server.recordsFor(ACCOUNT_A)[0].data.notes).toBe('v2')
  })

  it('una entrada legacy sin sendId recibe y persiste uno antes de enviar sin cambiar la versión de Dexie', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    const [captured] = await outboxRows(db)
    const legacy = { ...(captured as unknown as Record<string, unknown>) }
    delete legacy.sendId
    await db.table('syncOutbox').put(legacy as never)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport).push()
    expect(result.status).toBe('done')
    const [sent] = transport.calls[0].rows as unknown as Array<{ send_id?: string }>
    expect(typeof sent.send_id).toBe('string')
    const [stored] = await outboxRows(db)
    expect((stored as { sendId?: string }).sendId).toBe(sent.send_id)
    expect(db.verno).toBe(27)
  })

  it('D1: el reintento con hora futura recortada no pisa la edición posterior de otro teléfono', async () => {
    let serverNow = T0.getTime()
    const server = new FakeSyncServer({ now: () => new Date(serverNow) })
    const db = await openAccount()
    await addWorkout(db, 1, { notes: 'A1' })
    const [captured] = await outboxRows(db)
    await db.table('syncOutbox').update(captured.seq as number, {
      clientUpdatedAt: new Date(serverNow + 24 * 3600 * 1000).toISOString(),
    })
    server.failNetworkAfterNextPush = true
    const transport = createFakeSyncTransport(server)
    let now = new Date(serverNow)
    const engine = makeEngine(db, transport, { now: () => now })
    const first = await engine.push()
    expect(first.status).toBe('offline')
    expect(server.record(ACCOUNT_A, 'workouts', uid(101))?.data.notes).toBe('A1')
    serverNow += 5 * 60 * 1000
    const beforeB = server.record(ACCOUNT_A, 'workouts', uid(101))!
    const bRow = {
      table: 'workouts',
      record_key: uid(101),
      uid: uid(101),
      data: { uid: uid(101), localDate: '2026-12-01', notes: 'B2' },
      deleted: false,
      client_updated_at: new Date(serverNow).toISOString(),
      device: 'phone-b',
      send_id: 'send-b-1',
    } as SyncPushRow
    const bResult = server.push(ACCOUNT_A, [bRow])
    expect(bResult.results).toEqual([{ index: 1, status: 'applied' }])
    expect(server.record(ACCOUNT_A, 'workouts', uid(101))?.data.notes).toBe('B2')
    const bRevision = server.record(ACCOUNT_A, 'workouts', uid(101))?.revision
    expect(bRevision).toBeGreaterThan(beforeB.revision)
    const [pending] = await outboxRows(db)
    now = new Date(Date.parse(pending.nextAttemptAt!) + 1)
    serverNow += 10 * 60 * 1000
    const retry = await engine.push()
    expect(retry.status).toBe('done')
    const afterRetry = server.record(ACCOUNT_A, 'workouts', uid(101))!
    expect(afterRetry.data.notes).toBe('B2')
    expect(afterRetry.revision).toBe(bRevision)
    expect((await outboxRows(db))[0].status).toBe('sent')
  })

  it('los números con exponente cuentan con la expansión del jsonb del servidor', async () => {
    const db = await openAccount()
    await addWorkout(db, 1, {
      notes: 'exponente',
      blobNumbers: Array.from({ length: 3000 }, () => 1e21),
    })
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport).push()
    expect(result.status).toBe('done')
    expect(result.failed).toBe(1)
    expect(transport.calls).toHaveLength(0)
    expect((await outboxRows(db))[0]).toMatchObject({ status: 'failed', lastError: 'invalid_data' })
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(0)
  })

  it('una fila mayor que el límite del servidor se detecta antes de enviar con la medida del servidor y queda failed', async () => {
    const db = await openAccount()
    await addWorkout(db, 1, { notes: 'ok' })
    await addWorkout(db, 2, {
      notes: 'huge',
      blobArray: Array.from({ length: 22_000 }, () => 0),
    })
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport).push()
    expect(result.status).toBe('done')
    expect(result.pushed).toBe(1)
    expect(result.failed).toBe(1)
    expect(transport.calls.flatMap((call) => call.rows).map((row) => row.record_key)).toEqual([uid(101)])
    const entries = await outboxRows(db)
    expect(entries.find((entry) => entry.recordKey === uid(102))).toMatchObject({
      status: 'failed',
      lastError: 'invalid_data',
    })
    expect(entries.find((entry) => entry.recordKey === uid(101))?.status).toBe('sent')
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(1)
  })
})

describe('orden padre→hijo estable', () => {
  it('sube rutinas→días→ítems, alimentos→comidas y entrenos→series/diario en orden causal', async () => {
    const db = await openAccount()
    await db.table('workouts').add({
      id: 1,
      uid: uid(1),
      startedAt: OLD,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'w',
    } as never)
    await db.table('workoutSets').add({
      id: 1,
      uid: uid(2),
      workoutId: 1,
      exerciseId: 5,
      setNumber: 1,
      weightKg: 80,
      reps: 5,
      completed: true,
      createdAt: OLD,
    } as never)
    await db.table('sessionJournals').add({
      id: 1,
      uid: uid(3),
      workoutId: 1,
      energy: 4,
      sleep: 3,
      mood: 4,
      soreness: 2,
      createdAt: OLD,
    } as never)
    await db.table('foods').add({
      id: 1,
      uid: uid(4),
      name: 'Avena',
      foodKey: 'avena',
      kcal: 389,
      proteinG: 17,
      carbsG: 66,
      fatG: 7,
      category: 'cereal',
    } as never)
    await db.table('mealEntries').add({
      id: 1,
      uid: uid(5),
      localDate: '2026-12-01',
      mealType: 'lunch',
      items: [{ foodId: 1, foodKey: 'avena', grams: 50, kcal: 195, proteinG: 8.5, carbsG: 33, fatG: 3.5 }],
      createdAt: OLD,
    } as never)
    await db.table('routines').add({
      id: 10001,
      uid: uid(6),
      slug: 'mia',
      title: 'Mía',
      objective: 'fuerza',
      level: 'principiante',
      description: '',
      daysCount: 1,
      isCustom: true,
    } as never)
    await db.table('routineDays').add({
      id: 10002,
      uid: uid(7),
      routineId: 10001,
      dayIndex: 0,
      name: 'Día 1',
    } as never)
    await db.table('routineItems').add({
      id: 10003,
      uid: uid(8),
      routineDayId: 10002,
      exerciseId: 5,
      targetSets: 3,
      targetReps: 8,
      restSec: 60,
      order: 0,
    } as never)

    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const engine = makeEngine(db, transport)
    const result = await engine.push()
    expect(result.status).toBe('done')

    const flat = transport.calls.flatMap((call) => call.rows.map((row) => row.table))
    const pos = (table: string) => flat.indexOf(table)
    expect(pos('routines')).toBeLessThan(pos('routineDays'))
    expect(pos('routineDays')).toBeLessThan(pos('routineItems'))
    expect(pos('workouts')).toBeLessThan(pos('workoutSets'))
    expect(pos('workouts')).toBeLessThan(pos('sessionJournals'))
    expect(pos('foods')).toBeLessThan(pos('mealEntries'))
    expect(flat).toHaveLength(8)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(8)
  })
})

describe('red, reintentos y espera acotada', () => {
  it('corte de red tras aplicar el lote: no pierde ni duplica y el reintento idempotente completa', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    await addWorkout(db, 2)
    const server = new FakeSyncServer()
    server.failNetworkAfterNextPush = true
    const transport = createFakeSyncTransport(server)
    let now = T0
    const engine = makeEngine(db, transport, { now: () => now })

    const first = await engine.push()
    expect(first.status).toBe('offline')
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(2)
    let entries = await outboxRows(db)
    expect(entries.every((e) => e.status === 'pending' && e.attempts === 1)).toBe(true)
    expect(entries.every((e) => e.nextAttemptAt !== undefined)).toBe(true)

    // Antes del backoff no se reintenta ni se pierde nada.
    expect((await engine.push()).status).toBe('done')
    expect(transport.calls).toHaveLength(1)
    now = new Date(Date.parse(entries[0].nextAttemptAt!) + 1)
    const retry = await engine.push()
    expect(retry.status).toBe('done')
    entries = await outboxRows(db)
    expect(entries.every((e) => e.status === 'sent')).toBe(true)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(2)
    expect(transport.calls).toHaveLength(2)
  })

  it('backoff acotado: 8 intentos pasan a failed sin borrar datos locales', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    let calls = 0
    const transport: SyncPushTransport = {
      async push() {
        calls += 1
        throw new SyncPushTransportError('network', 'network')
      },
    }
    let now = T0
    const engine = makeEngine(db, transport, { now: () => now, jitterMs: () => 999_999_999 })
    for (let attempt = 1; attempt <= 7; attempt += 1) {
      const result = await engine.push()
      expect(result.status).toBe('offline')
      const [entry] = await outboxRows(db)
      expect(entry).toMatchObject({ status: 'pending', attempts: attempt, lastError: 'network' })
      const delay = Date.parse(entry.nextAttemptAt!) - now.getTime()
      expect(delay).toBeGreaterThan(0)
      expect(delay).toBeLessThanOrEqual(15 * 60_000)
      now = new Date(Date.parse(entry.nextAttemptAt!) + 1)
    }
    const last = await engine.push()
    expect(last.status).toBe('offline')
    const [failed] = await outboxRows(db)
    expect(failed).toMatchObject({ status: 'failed', attempts: 8, lastError: 'network' })
    expect(failed.nextAttemptAt).toBeUndefined()
    expect(await db.table('workouts').count()).toBe(1)
    await engine.push()
    expect(calls).toBe(8)
  })

  it('413 / batch_too_large parte el lote y reintenta mitades sin perder filas', async () => {
    const db = await openAccount()
    for (let i = 1; i <= 6; i += 1) await addWorkout(db, i)
    const server = new FakeSyncServer()
    const base = createFakeSyncTransport(server)
    const transport: SyncPushTransport & { calls: typeof base.calls } = {
      calls: base.calls,
      async push(rows, options) {
        if (rows.length > 2) {
          base.calls.push({ userId: options.userId, rows })
          throw new SyncPushTransportError('too_large', 'batch_too_large')
        }
        return base.push(rows, options)
      },
    }
    const engine = makeEngine(db, transport)
    const result = await engine.push()
    expect(result.status).toBe('done')
    const entries = await outboxRows(db)
    expect(entries.every((e) => e.status === 'sent')).toBe(true)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(6)
    expect(transport.calls.filter((c) => c.rows.length <= 2).length).toBeGreaterThanOrEqual(3)
  })
})

describe('sesión y autorización', () => {
  it('401/needs_reauth deja la cola intacta', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    await addWorkout(db, 2)
    const before = await outboxRows(db)
    const transport: SyncPushTransport = {
      async push() {
        throw new SyncPushTransportError('unauthorized', 'unauthorized')
      },
    }
    const engine = makeEngine(db, transport)
    const result = await engine.push()
    expect(result.status).toBe('needs_reauth')
    expect(await outboxRows(db)).toEqual(before)
    const state = await db.table('syncState').get('state')
    expect(state?.status).toBe('needs_reauth')
  })

  it('sin sesión, sesión de otra cuenta o sesión vencida no corre ni llama al transporte', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    const before = await outboxRows(db)
    const calls: unknown[] = []
    const transport: SyncPushTransport = {
      async push() {
        calls.push(1)
        return { results: [] }
      },
    }
    for (const overrides of [
      { getSession: async () => null, reason: 'session_missing' },
      { getSession: async () => SESSION_B, reason: 'session_mismatch' },
      { isSessionValid: () => false, reason: 'session_expired' },
    ] as Array<Partial<PushEngineDeps> & { reason: string }>) {
      const { reason, ...rest } = overrides
      const result = await makeEngine(db, transport, rest).push()
      expect(result.status, reason).toBe('deferred')
      expect(result.reason, reason).toBe(reason)
    }
    expect(calls).toHaveLength(0)
    expect(await outboxRows(db)).toEqual(before)
  })

  it('cierre de sesión a mitad de tanda: no sigue mandando con la sesión vacía', async () => {
    const db = await openAccount()
    await db.table('routines').add({
      id: 10001,
      uid: uid(31),
      slug: 'mia',
      title: 'Mía',
      objective: 'fuerza',
      level: 'principiante',
      description: '',
      daysCount: 1,
      isCustom: true,
    } as never)
    await db.table('routineDays').add({
      id: 10002,
      uid: uid(32),
      routineId: 10001,
      dayIndex: 0,
      name: 'Día 1',
    } as never)
    let session: typeof SESSION_A | null = SESSION_A
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server, {
      beforeCall(call) {
        if (call.index === 0) session = null
      },
    })
    const result = await makeEngine(db, transport, { getSession: async () => session }).push()
    expect(result).toMatchObject({ status: 'deferred', reason: 'session_missing' })
    expect(transport.calls).toHaveLength(1)
    const entries = await outboxRows(db)
    expect(entries.find((e) => e.tableName === 'routines')?.status).toBe('sent')
    expect(entries.find((e) => e.tableName === 'routineDays')?.status).toBe('pending')
  })

  it('cambio de cuenta o cierre de sesión a mitad de tanda: no manda filas de A con la sesión de B', async () => {
    const db = await openAccount()
    await db.table('routines').add({
      id: 10001,
      uid: uid(1),
      slug: 'mia',
      title: 'Mía',
      objective: 'fuerza',
      level: 'principiante',
      description: '',
      daysCount: 1,
      isCustom: true,
    } as never)
    await db.table('routineDays').add({
      id: 10002,
      uid: uid(2),
      routineId: 10001,
      dayIndex: 0,
      name: 'Día 1',
    } as never)
    let session = SESSION_A
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server, {
      beforeCall(call) {
        if (call.index === 0) session = SESSION_B
      },
    })
    const engine = makeEngine(db, transport, { getSession: async () => session })
    const result = await engine.push()
    expect(result.status).toBe('deferred')
    expect(result.reason).toBe('session_mismatch')
    expect(transport.calls).toHaveLength(1)
    expect(transport.calls[0].userId).toBe(ACCOUNT_A)
    const entries = await outboxRows(db)
    expect(entries.find((e) => e.tableName === 'routines')?.status).toBe('sent')
    expect(entries.find((e) => e.tableName === 'routineDays')?.status).toBe('pending')
  })
})

describe('D3 estado HTTP del transporte', () => {
  it('5xx reintenta, 429 reintenta, 413 parte el lote, 401 needs_reauth y sin respuesta es offline', async () => {
    const db500 = await openAccount()
    await addWorkout(db500, 1)
    const r500 = await makeEngine(db500, {
      async push() {
        throw { status: 500, message: 'Internal Server Error' }
      },
    }).push()
    expect(r500.status).toBe('retry')
    const [entry500] = await outboxRows(db500)
    expect(entry500).toMatchObject({ status: 'pending', attempts: 1, lastError: 'http_500' })
    expect(await db500.table('syncState').get('state')).toMatchObject({
      status: 'retry',
      lastError: 'http_500',
    })
    await closeOpened()

    const db429 = await openAccount()
    await addWorkout(db429, 1)
    const r429 = await makeEngine(db429, {
      async push() {
        throw { status: 429, message: 'slow down' }
      },
    }).push()
    expect(r429.status).toBe('retry')
    expect((await outboxRows(db429))[0]).toMatchObject({
      status: 'pending',
      attempts: 1,
      lastError: 'rate_limit',
    })
    await closeOpened()

    const db401 = await openAccount()
    await addWorkout(db401, 1)
    const before401 = await outboxRows(db401)
    const r401 = await makeEngine(db401, {
      async push() {
        throw { status: 401, message: 'nope' }
      },
    }).push()
    expect(r401.status).toBe('needs_reauth')
    expect(await outboxRows(db401)).toEqual(before401)
    await closeOpened()

    const dbOff = await openAccount()
    await addWorkout(dbOff, 1)
    const rOff = await makeEngine(dbOff, {
      async push() {
        throw new TypeError('Failed to fetch')
      },
    }).push()
    expect(rOff.status).toBe('offline')
    expect((await outboxRows(dbOff))[0]).toMatchObject({
      status: 'pending',
      attempts: 1,
      lastError: 'network',
    })
    await closeOpened()

    const db413 = await openAccount()
    for (let i = 1; i <= 4; i += 1) await addWorkout(db413, i)
    const server = new FakeSyncServer()
    const base = createFakeSyncTransport(server)
    const transport: SyncPushTransport & { calls: typeof base.calls } = {
      calls: base.calls,
      async push(rows, options) {
        if (rows.length > 2) throw { status: 413, message: 'Payload Too Large' }
        return base.push(rows, options)
      },
    }
    const r413 = await makeEngine(db413, transport).push()
    expect(r413.status).toBe('done')
    expect((await outboxRows(db413)).every((entry) => entry.status === 'sent')).toBe(true)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(4)
  })

  it('varios hijos de un padre fallido se re-encolan en orden estable al aceptar el padre', async () => {
    const db = await openAccount()
    await db.table('routines').add({
      id: 10001,
      uid: uid(11),
      slug: 'mia',
      title: 'Mía',
      objective: 'fuerza',
      level: 'principiante',
      description: 'x'.repeat(70_000),
      daysCount: 2,
      isCustom: true,
    } as never)
    for (const [dayId, dayUid, dayIndex] of [
      [10002, uid(12), 0],
      [10004, uid(14), 1],
    ] as const) {
      await db.table('routineDays').add({
        id: dayId,
        uid: dayUid,
        routineId: 10001,
        dayIndex,
        name: `Día ${dayIndex + 1}`,
      } as never)
    }
    for (const [itemId, itemUid, dayId] of [
      [10003, uid(13), 10002],
      [10005, uid(15), 10004],
    ] as const) {
      await db.table('routineItems').add({
        id: itemId,
        uid: itemUid,
        routineDayId: dayId,
        exerciseId: 5,
        targetSets: 3,
        targetReps: 8,
        restSec: 60,
        order: 0,
      } as never)
    }
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const engine = makeEngine(db, transport)
    await engine.push()
    let entries = await outboxRows(db)
    expect(
      entries
        .filter((entry) => entry.tableName !== 'routines')
        .every((entry) => entry.status === 'failed' && entry.lastError === 'parent_failed' && entry.attempts === 0),
    ).toBe(true)

    await db.table('routines').update(10001, { description: 'ok' })
    const result = await engine.push()
    expect(result.status).toBe('done')
    entries = await outboxRows(db)
    expect(entries.every((entry) => entry.status === 'sent')).toBe(true)
    expect(transport.calls.flatMap((call) => call.rows.map((row) => row.table))).toEqual([
      'routines',
      'routineDays',
      'routineDays',
      'routineItems',
      'routineItems',
    ])
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(5)
  })
})

describe('guards de entorno', () => {
  it('con entreno activo, solo lectura, reset o restauración en curso no corre', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    const before = await outboxRows(db)
    const calls: unknown[] = []
    const transport: SyncPushTransport = {
      async push() {
        calls.push(1)
        return { results: [] }
      },
    }
    const cases: Array<[Partial<PushEngineDeps>, string]> = [
      [{ isActiveWorkout: () => true }, 'active_workout'],
      [{ isReadOnly: () => true }, 'read_only'],
      [{ isResetInProgress: () => true }, 'reset_in_progress'],
      [{ isRestoreInProgress: () => true }, 'restore_in_progress'],
      [{ accountsEnabled: () => false }, 'accounts_disabled'],
    ]
    for (const [overrides, reason] of cases) {
      const result = await makeEngine(db, transport, overrides).push()
      expect(result.status, reason).toBe('deferred')
      expect(result.reason, reason).toBe(reason)
    }
    expect(calls).toHaveLength(0)
    expect(await outboxRows(db)).toEqual(before)
  })

  it('vincula cada tanda a la base de cuenta y a su usuario: un accountId ajeno no manda filas de A con sesión de B', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport, {
      accountId: ACCOUNT_B,
      getSession: async () => SESSION_B,
      ownerId: 'tab-b',
    }).push()
    expect(result.status).toBe('deferred')
    expect(result.reason).toBe('not_account_db')
    expect(transport.calls).toHaveLength(0)
    expect(server.recordsFor(ACCOUNT_B)).toHaveLength(0)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(0)
  })

  it('por defecto respeta solo lectura y restauración en curso sin tocar la cola', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    const before = await outboxRows(db)
    const calls: unknown[] = []
    const transport: SyncPushTransport = {
      async push() {
        calls.push(1)
        return { results: [] }
      },
    }
    const engine = createPushEngine({
      db,
      transport,
      getSession: async () => SESSION_A,
      isSessionValid: () => true,
      now: () => T0,
    })
    setUserDataReadOnly(true)
    try {
      expect(await engine.push()).toMatchObject({ status: 'deferred', reason: 'read_only' })
    } finally {
      setUserDataReadOnly(false)
    }
    beginRestoreActivity()
    try {
      expect(await engine.push()).toMatchObject({ status: 'deferred', reason: 'restore_in_progress' })
    } finally {
      endRestoreActivity()
    }
    expect(calls).toHaveLength(0)
    expect(await outboxRows(db)).toEqual(before)
  })

  it('la base anónima no tiene motor', async () => {
    const db = await openAnonDb()
    const transport: SyncPushTransport = { push: async () => ({ results: [] }) }
    const result = await makeEngine(db, transport).push()
    expect(result).toMatchObject({ status: 'deferred', reason: 'not_account_db' })
  })

  it('por defecto lee el entreno activo del estado persistido y el reset del marcador', async () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    })
    const db = await openAccount()
    await addWorkout(db, 1)
    const calls: unknown[] = []
    const transport: SyncPushTransport = {
      async push() {
        calls.push(1)
        return { results: [] }
      },
    }
    values.set('gymLab-activeWorkout', JSON.stringify({ state: { startedAt: T0.toISOString() }, version: 0 }))
    const engine = createPushEngine({
      db,
      transport,
      getSession: async () => SESSION_A,
      isSessionValid: () => true,
      now: () => T0,
    })
    expect(await engine.push()).toMatchObject({ status: 'deferred', reason: 'active_workout' })
    values.delete('gymLab-activeWorkout')
    values.set('gymlab.resetInProgress', '1')
    expect(await engine.push()).toMatchObject({ status: 'deferred', reason: 'reset_in_progress' })
    expect(calls).toHaveLength(0)
    vi.unstubAllGlobals()
  })
})

describe('carreras y concurrencia', () => {
  it('una edición mientras la versión anterior está en vuelo no se pierde ni se marca sent', async () => {
    const db = await openAccount()
    await addWorkout(db, 1, { notes: 'v1' })
    const server = new FakeSyncServer()
    let edited = false
    const transport = createFakeSyncTransport(server, {
      async beforeCall(call) {
        if (call.index !== 0 || edited) return
        edited = true
        await new Promise((resolve) => setTimeout(resolve, 3))
        await db.table('workouts').update(1, { notes: 'v2' })
      },
    })
    const result = await makeEngine(db, transport, { now: () => new Date() }).push()
    expect(result.status).toBe('done')
    expect(transport.calls[0].rows[0].data.notes).toBe('v1')
    let entries = await outboxRows(db)
    expect(entries).toHaveLength(1)
    expect(entries[0].status).toBe('pending')
    const storedRow = (await db.table('workouts').get(1)) as Row
    expect(entries[0].clientUpdatedAt).toBe(storedRow.updatedAt)
    expect(server.recordsFor(ACCOUNT_A)[0].data.notes).toBe('v1')
    // La versión nueva sale en el ciclo siguiente y gana por ser más reciente.
    const second = await makeEngine(db, transport, { now: () => new Date(Date.now() + 1) }).push()
    expect(second.status).toBe('done')
    entries = await outboxRows(db)
    expect(entries[0].status).toBe('sent')
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(1)
    expect(server.recordsFor(ACCOUNT_A)[0].data.notes).toBe('v2')
  })

  it('edición en vuelo en el mismo milisegundo: la versión nueva no se marca sent', async () => {
    const db = await openAccount()
    await addWorkout(db, 1, { notes: 'v1' })
    const initial = (await outboxRows(db))[0]
    const server = new FakeSyncServer()
    let edited = false
    const transport = createFakeSyncTransport(server, {
      async beforeCall(call) {
        if (call.index !== 0 || edited) return
        edited = true
        await db.table('workouts').update(1, { notes: 'v2' })
        // Mismo milisegundo que la versión anterior: la captura coalesce con la misma hora.
        await db.table('syncOutbox').update(initial.seq as number, {
          clientUpdatedAt: initial.clientUpdatedAt,
        })
      },
    })
    await makeEngine(db, transport, { now: () => new Date() }).push()
    let entries = await outboxRows(db)
    expect(entries[0].status).toBe('pending')
    await makeEngine(db, transport, { now: () => new Date(Date.now() + 5) }).push()
    entries = await outboxRows(db)
    expect(entries[0].status).toBe('sent')
    expect(server.recordsFor(ACCOUNT_A)[0].data.notes).toBe('v2')
  })

  it('tombstone en vuelo y fila recreada: el borrado viejo no pisa el alta nueva', async () => {
    const db = await openAccount()
    await db.table('workouts').add({
      id: 1,
      uid: uid(50),
      startedAt: OLD,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'original',
    } as never)
    // Sincroniza el alta original para que el borrado sea una edición real del servidor.
    const server = new FakeSyncServer()
    const transport0 = createFakeSyncTransport(server)
    await makeEngine(db, transport0, { now: () => new Date() }).push()
    await db.table('syncOutbox').clear()
    await db.table('workouts').delete(1)
    let recreated = false
    const transport = createFakeSyncTransport(server, {
      async beforeCall(call) {
        if (call.index !== 0 || recreated) return
        recreated = true
        await new Promise((resolve) => setTimeout(resolve, 3))
        await db.table('workouts').add({
          id: 2,
          uid: uid(50),
          startedAt: OLD,
          finishedAt: null,
          routineId: null,
          routineDayId: null,
          localDate: '2026-12-01',
          notes: 'recreado',
        } as never)
      },
    })
    await makeEngine(db, transport, { now: () => new Date() }).push()
    let entries = await outboxRows(db)
    expect(entries[0]).toMatchObject({ op: 'upsert', status: 'pending' })
    expect(await db.table('syncTombstones').count()).toBe(0)
    expect(server.record(ACCOUNT_A, 'workouts', uid(50))?.deleted).toBe(true)
    await makeEngine(db, transport, { now: () => new Date(Date.now() + 10) }).push()
    entries = await outboxRows(db)
    expect(entries[0].status).toBe('sent')
    const final = server.record(ACCOUNT_A, 'workouts', uid(50))
    expect(final?.deleted).toBe(false)
    expect(final?.data.notes).toBe('recreado')
  })

  it('dos pestañas a la vez: un solo runner con lock y liberación al terminar', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    const server = new FakeSyncServer()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let entered!: () => void
    const enteredGate = new Promise<void>((resolve) => {
      entered = resolve
    })
    const transport: SyncPushTransport = {
      async push(rows, options) {
        entered()
        await gate
        return server.push(options.userId, rows)
      },
    }
    const e1 = makeEngine(db, transport, { ownerId: 'tab-1' })
    const p1 = e1.push()
    await enteredGate
    const transport2 = { push: vi.fn(async () => ({ results: [] })) }
    const e2 = makeEngine(db, transport2, { ownerId: 'tab-2' })
    const second = await e2.push()
    expect(second.status).toBe('in_progress')
    expect(transport2.push).not.toHaveBeenCalled()
    release()
    const first = await p1
    expect(first.status).toBe('done')
    expect((await outboxRows(db)).every((e) => e.status === 'sent')).toBe(true)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(1)
    expect(await db.table('syncState').get('lock')).toBeUndefined()
  })

  it('holder muerto y app cerrada a mitad de lote: el lease vence, se recupera y no duplica', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    const server = new FakeSyncServer()
    let inFlight!: () => void
    const started = new Promise<void>((resolve) => {
      inFlight = resolve
    })
    const hungTransport: SyncPushTransport = {
      push() {
        inFlight()
        return new Promise(() => undefined)
      },
    }
    const first = makeEngine(db, hungTransport, { now: () => T0, ownerId: 'dead-tab', lockLeaseMs: 60_000 })
    void first.push()
    await started
    expect((await outboxRows(db))[0].status).toBe('pending')
    const transport2 = createFakeSyncTransport(server)
    const recovered = await makeEngine(db, transport2, {
      now: () => new Date(T0.getTime() + 60_001),
      ownerId: 'new-tab',
    }).push()
    expect(recovered.status).toBe('done')
    expect((await outboxRows(db)).every((e) => e.status === 'sent')).toBe(true)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(1)
  })
})

describe('rechazos, cuota y padres', () => {
  it('un padre rechazado marca failed a sus hijos sin consumir intentos y al corregirlo se suben en orden padre→hijo', async () => {
    const db = await openAccount()
    await db.table('routines').add({
      id: 10001,
      uid: uid(11),
      slug: 'mia',
      title: 'Mía',
      objective: 'fuerza',
      level: 'principiante',
      description: 'x'.repeat(70_000),
      daysCount: 1,
      isCustom: true,
    } as never)
    await db.table('routineDays').add({
      id: 10002,
      uid: uid(12),
      routineId: 10001,
      dayIndex: 0,
      name: 'Día 1',
    } as never)
    await db.table('routineItems').add({
      id: 10003,
      uid: uid(13),
      routineDayId: 10002,
      exerciseId: 5,
      targetSets: 3,
      targetReps: 8,
      restSec: 60,
      order: 0,
    } as never)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const engine = makeEngine(db, transport)
    const first = await engine.push()
    expect(first.status).toBe('done')
    let entries = await outboxRows(db)
    expect(entries.find((e) => e.tableName === 'routines')).toMatchObject({
      status: 'failed',
      lastError: 'invalid_data',
    })
    expect(entries.find((e) => e.tableName === 'routineDays')).toMatchObject({
      status: 'failed',
      lastError: 'parent_failed',
      attempts: 0,
    })
    expect(entries.find((e) => e.tableName === 'routineItems')).toMatchObject({
      status: 'failed',
      lastError: 'parent_failed',
      attempts: 0,
    })
    expect(entries.find((e) => e.tableName === 'routineDays')?.nextAttemptAt).toBeUndefined()
    expect(transport.calls).toHaveLength(0)

    const idle = await engine.push()
    expect(idle.status).toBe('done')
    expect(transport.calls).toHaveLength(0)
    entries = await outboxRows(db)
    expect(entries.find((e) => e.tableName === 'routineDays')).toMatchObject({
      status: 'failed',
      lastError: 'parent_failed',
      attempts: 0,
    })

    await db.table('routines').update(10001, { description: 'ok' })
    const second = await engine.push()
    expect(second.status).toBe('done')
    entries = await outboxRows(db)
    expect(entries.every((e) => e.status === 'sent')).toBe(true)
    expect(transport.calls.flatMap((c) => c.rows.map((r) => r.table))).toEqual([
      'routines',
      'routineDays',
      'routineItems',
    ])
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(3)
  })

  it('quota_exceeded no toca la cola, detiene el ciclo y guarda el error', async () => {
    const db = await openAccount()
    await addWorkout(db, 1)
    await addWorkout(db, 2)
    const before = await outboxRows(db)
    const server = new FakeSyncServer({ quotaRows: 1 })
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport).push()
    expect(result.status).toBe('retry')
    expect(result.failed).toBe(0)
    expect(result.remaining).toBe(2)
    expect(await outboxRows(db)).toEqual(before)
    expect(await db.table('workouts').count()).toBe(2)
    expect(server.recordsFor(ACCOUNT_A)).toHaveLength(0)
    const state = await db.table('syncState').get('state')
    expect(state).toMatchObject({ status: 'retry', lastError: 'quota_exceeded' })
  })

  it('una referencia local irresoluble queda failed y nunca se envía rota; el resto sí sube', async () => {
    const db = await openAccount()
    await db.table('workoutSets').add({
      id: 1,
      uid: uid(70),
      workoutId: 999,
      exerciseId: 5,
      setNumber: 1,
      weightKg: 80,
      reps: 5,
      completed: true,
      createdAt: OLD,
    } as never)
    await addWorkout(db, 2)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport).push()
    expect(result.status).toBe('done')
    expect(result.failed).toBe(1)
    const entries = await outboxRows(db)
    expect(entries.find((e) => e.tableName === 'workoutSets')).toMatchObject({
      status: 'failed',
      lastError: 'unresolved_reference',
    })
    expect(entries.find((e) => e.tableName === 'workouts')?.status).toBe('sent')
    expect(transport.calls.flatMap((c) => c.rows.map((r) => r.table))).toEqual(['workouts'])
  })
})

describe('reloj atrasado', () => {
  it('una edición hecha con el reloj atrás avanza su hora por encima de lo aceptado y no queda stale', async () => {
    const db = await openAccount()
    await addWorkout(db, 1, { notes: 'v1' })
    const server = new FakeSyncServer({ now: () => new Date('2027-01-01T00:00:00.000Z') })
    const transport = createFakeSyncTransport(server)
    const entry1 = (await outboxRows(db))[0]
    await db.table('syncOutbox').update(entry1.seq, { clientUpdatedAt: '2026-12-22T10:05:00.000Z' })
    await makeEngine(db, transport, { now: () => new Date('2026-12-22T10:05:00.000Z') }).push()
    expect(server.record(ACCOUNT_A, 'workouts', uid(101))?.clientUpdatedAt).toBe(
      Date.parse('2026-12-22T10:05:00.000Z'),
    )
    // El reloj retrocede y el usuario edita: la outbox guarda una hora más vieja.
    await new Promise((resolve) => setTimeout(resolve, 3))
    await db.table('workouts').update(1, { notes: 'v2' })
    const entry2 = (await outboxRows(db)).find((e) => e.tableName === 'workouts')!
    expect(entry2.lastAckedAt).toBe('2026-12-22T10:05:00.000Z')
    await db.table('syncOutbox').update(entry2.seq, {
      clientUpdatedAt: '2026-12-22T10:00:00.000Z',
    })
    const result = await makeEngine(db, transport, {
      now: () => new Date('2026-12-22T10:00:00.000Z'),
    }).push()
    expect(result.status).toBe('done')
    const row = server.record(ACCOUNT_A, 'workouts', uid(101))!
    expect(row.data.notes).toBe('v2')
    expect(row.clientUpdatedAt).toBeGreaterThan(Date.parse('2026-12-22T10:05:00.000Z'))
  })
})

describe('borrados y tombstones en el cable', () => {
  it('un tombstone viaja con su identidad, marca pushedAt al confirmarse y no manda la fila borrada', async () => {
    const db = await openAccount()
    await db.table('bodyWeight').add({
      id: 1,
      uid: uid(60),
      localDate: '2026-12-20',
      weightKg: 80,
      note: 'privada',
      createdAt: OLD,
    } as never)
    await db.table('workouts').add({
      id: 1,
      uid: uid(61),
      startedAt: OLD,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-20',
      notes: 'borrado',
    } as never)
    await db.table('syncOutbox').clear()
    await db.table('bodyWeight').delete(1)
    await db.table('workouts').delete(1)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport).push()
    expect(result.status).toBe('done')
    const rows = transport.calls.flatMap((c) => c.rows)
    const weightDelete = rows.find((r) => r.table === 'bodyWeight')!
    expect(weightDelete).toMatchObject({
      table: 'bodyWeight',
      record_key: '2026-12-20',
      deleted: true,
      data: { localDate: '2026-12-20' },
    })
    expect(weightDelete.deleted_at).toBeDefined()
    expect(JSON.stringify(rows)).not.toContain('privada')
    expect(JSON.stringify(rows)).not.toContain('borrado')
    const workDelete = rows.find((r) => r.table === 'workouts')!
    expect(workDelete).toMatchObject({ deleted: true, data: {}, uid: uid(61) })
    expect(server.record(ACCOUNT_A, 'bodyWeight', '2026-12-20')?.deleted).toBe(true)
    const stones = (await db.table('syncTombstones').toArray()) as Array<Record<string, unknown>>
    expect(stones).toHaveLength(2)
    expect(stones.every((stone) => typeof stone.pushedAt === 'string')).toBe(true)
  })
})

describe('lo que nunca viaja y datos del usuario en catálogo', () => {
  it('fotos, avatar, claves de dispositivo, salud y blobs nunca llegan al cable', async () => {
    const db = await openAccount()
    await db.table('progressPhotos').add({
      id: 1,
      localDate: '2026-12-01',
      frontUri: 'data:image/jpeg;base64,foto-secreta',
      sideUri: null,
      backUri: null,
      note: 'nota-privada',
      createdAt: OLD,
    } as never)
    await db.table('wearableDays').add({
      id: 1,
      localDate: '2026-12-01',
      updatedAt: OLD,
      steps: 1234,
    } as never)
    await db.table('meta').add({ key: 'avatarUri', value: 'file://avatar-secreto' })
    await db.table('meta').add({ key: 'theme', value: 'night' })
    await db.table('meta').add({ key: 'settings', value: '{"telemetry":true}' })
    await db.table('meta').add({ key: 'profileName', value: 'Ana' })
    await db.table('workouts').add({
      id: 1,
      uid: uid(90),
      startedAt: OLD,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'normal',
      photoBlob: new Blob(['contenido-binario']),
      updatedAt: undefined,
    } as never)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport).push()
    expect(result.status).toBe('done')
    const entries = await outboxRows(db)
    expect(entries.map((e) => `${e.tableName}:${e.recordKey}`).sort()).toEqual([
      `meta:profileName`,
      `workouts:${uid(90)}`,
    ])
    const wire = allPayloadText(transport.calls)
    expect(wire).not.toContain('foto-secreta')
    expect(wire).not.toContain('nota-privada')
    expect(wire).not.toContain('avatar-secreto')
    expect(wire).not.toContain('telemetry')
    expect(wire).not.toContain('wearable')
    expect(wire).not.toContain('photoBlob')
    expect(transport.calls.flatMap((c) => c.rows).find((r) => r.table === 'meta')?.data).toMatchObject({
      key: 'profileName',
      value: 'Ana',
    })
  })

  it('un ejercicio añadido a un día del catálogo sube con slug + dayIndex sin crear la rutina', async () => {
    const db = await openAccount()
    await db.table('exercises').add({
      id: 5,
      slug: 'sentadilla',
      name: 'Sentadilla',
      muscleGroup: 'pierna',
      equipment: ['barbell'],
      instructions: '',
    } as never)
    await db.table('routines').add({
      id: 1,
      slug: 'full-body',
      title: 'Full body',
      objective: 'fuerza',
      level: 'principiante',
      description: '',
      daysCount: 1,
      isCustom: false,
    } as never)
    await db.table('routineDays').add({ id: 2, routineId: 1, dayIndex: 0, name: 'Día 1' } as never)
    // El catálogo no se debe encolar.
    expect((await outboxRows(db)).filter((e) => e.tableName === 'routines' || e.tableName === 'routineDays')).toHaveLength(0)
    await db.table('routineItems').add({
      id: 10001,
      routineDayId: 2,
      exerciseId: 5,
      targetSets: 3,
      targetReps: 8,
      restSec: 60,
      order: 9,
    } as never)
    const server = new FakeSyncServer()
    const transport = createFakeSyncTransport(server)
    const result = await makeEngine(db, transport).push()
    expect(result.status).toBe('done')
    expect(transport.calls).toHaveLength(1)
    const [row] = transport.calls[0].rows
    expect(row.table).toBe('routineItems')
    expect(row.data).toMatchObject({
      routineSlug: 'full-body',
      dayIndex: 0,
      exerciseSlug: 'sentadilla',
      exerciseId: 5,
      order: 9,
    })
    expect(row.data).not.toHaveProperty('routineDayId')
    expect(row.data).not.toHaveProperty('id')
    expect(server.recordsFor(ACCOUNT_A).map((r) => r.table)).toEqual(['routineItems'])
    const [entry] = await outboxRows(db)
    expect(isLiveOutboxStatus(entry.status)).toBe(false)
  })
})
