// Propósito: Escenarios S10 de cascada derivada con tres teléfonos sobre el servidor falso: delete propio vs borrado de padre vs edición de hijo en tiempos distintos, empates a borrado, llegada hijo/padre en páginas 1/7/500, ciclos borrar/revivir, teléfono sin contenido del padre, y entreno vinculado a rutina borrada; además captura: borrado derivado no sube y reemplazar hijos de un padre vivo sí.
// Cubre: F150 T4d (S10, S8, L8–L11, diseño §3.2, §3.6, §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/derivedCascadeScenarios.test.ts
import 'fake-indexeddb/auto'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import type { DexieOptions } from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks, markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import { dbNameFor } from '@/domain/accountDb'
import type { SyncOutboxRow, SyncPushRow, SyncStateRow } from '@/domain/sync'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import {
  ACCOUNT_A,
  makeWire,
  seedLocal,
} from '../../../helpers/sincronizacion/pullFixtures'

const START = Date.parse('2026-12-30T12:00:00.000Z')
const at = (seconds: number): string => new Date(START + seconds * 1000).toISOString()

type Row = Record<string, unknown>

interface Device {
  id: string
  db: GymLabDB
  clock: number
  calls: number
}

const openDevice = async (id: string): Promise<Device> => {
  const indexedDB = new IDBFactory()
  const options = { indexedDB, IDBKeyRange } as unknown as DexieOptions
  const db = createDb(dbNameFor(ACCOUNT_A), options)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  await db.transaction('rw', ['exercises', 'routines', 'routineDays', 'syncOutbox', 'syncTombstones'], async (tx) => {
    markRestoreTransaction(tx)
    await db.table('exercises').bulkPut([
      { id: 5, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
      { id: 7, slug: 'sentadilla', name: 'Sentadilla', muscleGroup: 'piernas', equipment: ['barra'], instructions: '' },
    ])
  })
  await db.table('syncOutbox').clear()
  await db.table('syncTombstones').clear()
  return { id, db, clock: START, calls: 0 }
}

const setClock = (device: Device, seconds: number): void => {
  device.clock = START + seconds * 1000
  vi.setSystemTime(new Date(device.clock))
}

const transportOf = (device: Device, server: FakeSyncServer) => ({
  push: createPushEngine({
    db: device.db,
    transport: {
      async push(rows: SyncPushRow[], options: { userId: string }) {
        return server.push(options.userId, rows)
      },
    },
    getSession: async () => session,
    isSessionValid: () => true,
    isActiveWorkout: () => false,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    accountsEnabled: () => true,
    now: () => new Date(device.clock),
    ownerId: 'dev-' + device.id,
    jitterMs: () => 0,
  }),
  pull: (pageSize = 500) =>
    createPullEngine({
      db: device.db,
      transport: {
        async pull(cursors: Record<string, number>, options: { limit: number }) {
          return server.pull(ACCOUNT_A, cursors, options.limit)
        },
      },
      pageSize,
      getSession: async () => session,
      isSessionValid: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      accountsEnabled: () => true,
      now: () => new Date(device.clock),
      ownerId: 'dev-' + device.id,
    }),
})

const session = {
  userId: ACCOUNT_A,
  email: 'scen@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}

const sync = async (device: Device, server: FakeSyncServer, pageSize = 500): Promise<void> => {
  vi.setSystemTime(new Date(device.clock))
  const engines = transportOf(device, server)
  const push = await engines.push.push()
  expect(push.status, JSON.stringify(push)).toBe('done')
  let pull = await engines.pull(pageSize).pull()
  expect(pull.status, JSON.stringify(pull)).toBe('done')
  // segunda pasada para aplicar lo que llegó en pending y reintentos
  pull = await engines.pull(pageSize).pull()
  expect(pull.status, JSON.stringify(pull)).toBe('done')
  device.calls += 1
}

const rows = async (device: Device, table: string): Promise<Row[]> =>
  (await device.db.table(table).toArray()) as Row[]

const liveOutbox = async (device: Device): Promise<SyncOutboxRow[]> =>
  ((await device.db.table('syncOutbox').toArray()) as SyncOutboxRow[]).filter(
    (entry) => entry.status === 'pending' || entry.status === 'failed',
  )

const pullAll = async (device: Device, server: FakeSyncServer, pageSize = 500): Promise<void> => {
  vi.setSystemTime(new Date(device.clock))
  for (let i = 0; i < 8; i += 1) {
    const result = await transportOf(device, server).pull(pageSize).pull()
    expect(result.status, JSON.stringify(result)).toBe('done')
    if (result.applied === 0 && result.kept === 0 && result.pendingRetries === 0) break
  }
}

const addWorkoutWithSets = async (device: Device, uidSuffix: string): Promise<{
  workout: Row
  sets: Row[]
}> => {
  const wuid = `00000000-0000-4000-8000-${String(uidSuffix).padStart(12, '0')}`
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
  const workout = (await device.db.table('workouts').get(1)) as Row
  for (const [index, patch] of [
    [1, { weightKg: 80 }],
    [2, { weightKg: 85 }],
  ] as const) {
    await device.db.table('workoutSets').add({
      id: index,
      workoutId: 1,
      exerciseId: 5,
      setNumber: index,
      weightKg: patch.weightKg,
      reps: 5,
      completed: true,
      isWarmup: false,
      createdAt: at(0),
    } as never)
  }
  const sets = await rows(device, 'workoutSets')
  return { workout, sets }
}

const addRoutineWithDayItems = async (device: Device): Promise<{
  routine: Row
  day: Row
  items: Row[]
}> => {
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
  const routine = (await device.db.table('routines').get(10000)) as Row
  await device.db.table('routineDays').add({
    id: 10000,
    uid: '00000000-0000-4000-8000-000000000101',
    routineId: 10000,
    dayIndex: 0,
    name: 'Día A',
  } as never)
  const day = (await device.db.table('routineDays').get(10000)) as Row
  await device.db.table('routineItems').bulkAdd([
    {
      id: 10000,
      uid: '00000000-0000-4000-8000-000000000102',
      routineDayId: 10000,
      exerciseId: 5,
      targetSets: 3,
      targetReps: 8,
      restSec: 60,
      order: 0,
    },
    {
      id: 10001,
      uid: '00000000-0000-4000-8000-000000000103',
      routineDayId: 10000,
      exerciseId: 7,
      targetSets: 3,
      targetReps: 8,
      restSec: 60,
      order: 1,
    },
  ] as never[])
  const items = await rows(device, 'routineItems')
  return { routine, day, items }
}

const deleteWorkoutLocally = async (device: Device, seconds: number): Promise<void> => {
  setClock(device, seconds)
  await device.db.transaction('rw', ['workouts', 'workoutSets', 'sessionJournals'], async () => {
    await device.db.table('workoutSets').delete(1)
    await device.db.table('workoutSets').delete(2)
    await device.db.table('workouts').delete(1)
  })
}

const deleteRoutineLocally = async (device: Device, seconds: number): Promise<void> => {
  setClock(device, seconds)
  await device.db.transaction('rw', ['routines', 'routineDays', 'routineItems'], async () => {
    await device.db.table('routineItems').clear()
    await device.db.table('routineDays').delete(10000)
    await device.db.table('routines').delete(10000)
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  setAccountsUiEnabledForTests(true)
  vi.setSystemTime(new Date(START))
})

afterEach(() => {
  vi.useRealTimers()
  setAccountsUiEnabledForTests(false)
})

describe('captura: cascada derivada no se sube; hijos de padre vivo sí', () => {
  it('borrar un padre con sus hijos en la misma transacción solo encola el borrado del padre y aparta a los hijos con su hora', async () => {
    const a = await openDevice('cap1')
    const { workout } = await addWorkoutWithSets(a, '201')
    await a.db.table('syncOutbox').clear()
    setClock(a, 5)
    await deleteWorkoutLocally(a, 10)
    const outbox = await a.db.table('syncOutbox').toArray() as SyncOutboxRow[]
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({ tableName: 'workouts', recordKey: workout.uid, op: 'delete' })
    expect(await rows(a, 'workoutSets')).toEqual([])
    const states = (await a.db.table('syncState').toArray()) as SyncStateRow[]
    const parked = states.filter((s) => s.parkedLocal)
    expect(parked.map((s) => s.parkedLocal?.tableName).sort()).toEqual(['workoutSets', 'workoutSets'])
    expect(parked.every((s) => s.parkedLocal?.updatedAt === at(0))).toBe(true)
  })

  it('reconocer la cascada en cualquier orden: hijos borrados antes que el padre', async () => {
    const a = await openDevice('cap2')
    await addWorkoutWithSets(a, '202')
    await a.db.table('syncOutbox').clear()
    setClock(a, 10)
    await a.db.transaction('rw', ['workouts', 'workoutSets'], async () => {
      await a.db.table('workoutSets').delete(1)
      await a.db.table('workoutSets').delete(2)
      await a.db.table('workouts').delete(1)
    })
    const outbox = await a.db.table('syncOutbox').toArray() as SyncOutboxRow[]
    expect(outbox.map((e) => `${e.tableName}:${e.op}`)).toEqual(['workouts:delete'])
  })

  it('un hijo borrado por separado sí sube su borrado', async () => {
    const a = await openDevice('cap3')
    await addWorkoutWithSets(a, '203')
    await a.db.table('syncOutbox').clear()
    setClock(a, 7)
    await a.db.table('workoutSets').delete(1)
    const outbox = await a.db.table('syncOutbox').toArray() as SyncOutboxRow[]
    expect(outbox.map((e) => `${e.tableName}:${e.op}`)).toEqual(['workoutSets:delete'])
  })

  it('guardar una rutina editada que reemplaza días e ítems de un padre vivo sube los borrados reales de los hijos', async () => {
    const a = await openDevice('cap4')
    await addRoutineWithDayItems(a)
    await a.db.table('syncOutbox').clear()
    await a.db.table('syncTombstones').clear()
    setClock(a, 15)
    await a.db.transaction('rw', ['routines', 'routineDays', 'routineItems'], async () => {
      await a.db.table('routines').update(10000, { title: 'Propia editada' })
      await a.db.table('routineItems').clear()
      await a.db.table('routineDays').delete(10000)
      await a.db.table('routineDays').add({
        id: 10000,
        uid: '00000000-0000-4000-8000-000000000111',
        routineId: 10000,
        dayIndex: 0,
        name: 'Día B',
      } as never)
      await a.db.table('routineItems').add({
        id: 10000,
        routineDayId: 10000,
        exerciseId: 5,
        targetSets: 3,
        targetReps: 8,
        restSec: 60,
        order: 0,
      } as never)
    })
    const outbox = await a.db.table('syncOutbox').toArray() as SyncOutboxRow[]
    const deletes = outbox.filter((e) => e.op === 'delete').map((e) => e.tableName).sort()
    expect(deletes).toEqual(['routineDays', 'routineItems', 'routineItems'])
  })
})

describe('escenarios S10 con tres teléfonos', () => {
  it('SC1: S1 borrado propio offline a 5 s, W borrado en otro a 10 s, S2 editado a 30 s -> W vuelve, S1 sigue borrado, S2 nuevo', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('sc1a')
    const b = await openDevice('sc1b')
    const c = await openDevice('sc1c')
    const { sets } = await addWorkoutWithSets(a, '211')
    setClock(a, 1)
    await sync(a, server)
    await pullAll(b, server)
    await pullAll(c, server)

    setClock(a, 5)
    await a.db.table('workoutSets').delete(1) // S1 explícito
    setClock(b, 10)
    await deleteWorkoutLocally(b, 10)
    setClock(c, 30)
    await c.db.table('workoutSets').update(2, { weightKg: 111 })

    await sync(a, server)
    await sync(b, server)
    await sync(c, server)
    for (let round = 0; round < 3; round += 1) {
      for (const d of [a, b, c]) await sync(d, server)
    }
    const final = [a, b, c]
    const expectedS2 = sets.find((s) => s.id === 2)?.uid
    for (const d of final) {
      expect((await rows(d, 'workouts')).map((r) => r.uid)).toEqual(['00000000-0000-4000-8000-000000000211'])
      const visibleSets = await rows(d, 'workoutSets')
      expect(visibleSets.map((r) => r.uid)).toEqual([expectedS2])
      expect(visibleSets[0].weightKg).toBe(111)
      expect(await liveOutbox(d)).toEqual([])
    }
  }, 30_000)

  it('SC2: S1 editado a 5 s, W borrado a 10 s y S2 editado a 30 s -> se conservan ambas ediciones', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('sc2a')
    const b = await openDevice('sc2b')
    const c = await openDevice('sc2c')
    await addWorkoutWithSets(a, '212')
    setClock(a, 1)
    await sync(a, server)
    await pullAll(b, server)
    await pullAll(c, server)

    setClock(a, 5)
    await a.db.table('workoutSets').update(1, { weightKg: 91 })
    await deleteWorkoutLocally(b, 10)
    setClock(c, 30)
    await c.db.table('workoutSets').update(2, { weightKg: 112 })
    await sync(a, server)
    await sync(b, server)
    await sync(c, server)
    for (let round = 0; round < 3; round += 1) {
      for (const d of [a, b, c]) await sync(d, server)
    }
    for (const d of [a, b, c]) {
      expect((await rows(d, 'workouts')).length).toBe(1)
      const visibleSets = await rows(d, 'workoutSets')
      expect((visibleSets.map((r) => r.weightKg) as number[]).sort((x, y) => x - y)).toEqual([91, 112])
      expect(await liveOutbox(d)).toEqual([])
    }
  }, 30_000)

  it('SC3: rutina borrada, artículo 1 editado en A a 20 s e item 2 en B a 21 s offline -> ambos cambios y rutina/día una vez', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('sc3a')
    const b = await openDevice('sc3b')
    const c = await openDevice('sc3c')
    await addRoutineWithDayItems(a)
    setClock(a, 1)
    await sync(a, server)
    await pullAll(b, server)
    await pullAll(c, server)

    await deleteRoutineLocally(c, 10)
    setClock(a, 20)
    await a.db.table('routineItems').update(10000, { targetReps: 11 })
    setClock(b, 21)
    await b.db.table('routineItems').update(10001, { targetReps: 12 })
    await sync(a, server)
    await sync(b, server)
    await sync(c, server)
    for (let i = 0; i < 3; i += 1) for (const d of [a, b, c]) await sync(d, server)
    for (const d of [a, b, c]) {
      expect(await rows(d, 'routines')).toHaveLength(1)
      expect(await rows(d, 'routineDays')).toHaveLength(1)
      const items = await rows(d, 'routineItems')
      expect(items).toHaveLength(2)
      expect(items.map((r) => r.targetReps).sort()).toEqual([11, 12])
      expect(await liveOutbox(d)).toEqual([])
    }
  }, 30_000)

  it('SC4: un borrado posterior a 40 s gana; empate hijo = borrado gana el borrado', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('sc4a')
    const b = await openDevice('sc4b')
    await addWorkoutWithSets(a, '214')
    setClock(a, 1)
    await sync(a, server)
    await pullAll(b, server)
    await deleteWorkoutLocally(b, 10)
    setClock(a, 20)
    await a.db.table('workoutSets').update(1, { weightKg: 95 })
    await sync(a, server)
    await sync(b, server)
    expect(await rows(a, 'workouts')).toHaveLength(1)
    // SC4 posterior: borrar W a 40 gana sobre cualquier edición anterior.
    await deleteWorkoutLocally(b, 40)
    await sync(b, server)
    await sync(a, server)
    for (const d of [a, b]) {
      expect(await rows(d, 'workouts')).toEqual([])
      expect(await rows(d, 'workoutSets')).toEqual([])
      expect(await liveOutbox(d)).toEqual([])
    }
    // Empate: S editado a 60 y W borrado a 60 en el mismo instante gana el borrado.
    const server2 = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const c = await openDevice('sc4c')
    const d = await openDevice('sc4d')
    await addWorkoutWithSets(c, '215')
    setClock(c, 1)
    await sync(c, server2)
    await pullAll(d, server2)
    setClock(d, 60)
    await d.db.transaction('rw', ['workouts', 'workoutSets'], async () => {
      await d.db.table('workoutSets').update(1, { weightKg: 99 })
      await d.db.table('workouts').delete(1)
      await d.db.table('workoutSets').delete(1)
      await d.db.table('workoutSets').delete(2)
    })
    await sync(c, server2)
    await sync(d, server2)
    await sync(c, server2)
    expect(await rows(c, 'workouts')).toEqual([])
    expect(await rows(c, 'workoutSets')).toEqual([])
  }, 30_000)

  it('SC5: un hijo llega antes o después de su padre con páginas 1, 7 y 500', async () => {
    for (const pageSize of [1, 7, 500]) {
      const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
      const source = await openDevice('sc5s' + pageSize)
      await addWorkoutWithSets(source, String(220 + pageSize))
      setClock(source, 1)
      await sync(source, server)
      // Forzar revisiones: el servidor ya tiene padre→hijo; además probamos hijo primero empujando aparte.
      const childFirst = new FakeSyncServer({ now: () => new Date(START + 200_000) })
      const writer = await openDevice('sc5w' + pageSize)
      setClock(writer, 1)
      await writer.db.table('workouts').add({
        id: 1,
        startedAt: at(0),
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2026-12-30',
        notes: 'child-first',
      } as never)
      const workout = (await writer.db.table('workouts').get(1)) as Row
      await writer.db.table('workoutSets').add({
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
      const set = (await writer.db.table('workoutSets').get(1)) as Row
      // Empuja primero el hijo y después el padre para que el hijo tenga revisión menor.
      const childWire: SyncPushRow = {
        table: 'workoutSets',
        record_key: set.uid as string,
        uid: set.uid as string,
        data: {
          uid: set.uid,
          workoutUid: workout.uid,
          exerciseId: 5,
          setNumber: 1,
          weightKg: 80,
          reps: 5,
          completed: true,
          isWarmup: false,
          createdAt: at(0),
          updatedAt: set.updatedAt,
        },
        deleted: false,
        client_updated_at: at(0),
        device: 'writer',
        send_id: 'confirm-child-first-' + pageSize,
      }
      childFirst.push(ACCOUNT_A, [childWire])
      const parentWire: SyncPushRow = {
        table: 'workouts',
        record_key: workout.uid as string,
        uid: workout.uid as string,
        data: {
          uid: workout.uid,
          startedAt: at(0),
          finishedAt: null,
          routineId: null,
          routineDayId: null,
          localDate: '2026-12-30',
          notes: 'child-first',
          updatedAt: workout.updatedAt,
        },
        deleted: false,
        client_updated_at: at(0),
        device: 'writer',
        send_id: 'confirm-parent-first-' + pageSize,
      }
      childFirst.push(ACCOUNT_A, [parentWire])
      const reader = await openDevice('sc5r' + pageSize)
      await pullAll(reader, childFirst, pageSize)
      expect(await rows(reader, 'workouts')).toHaveLength(1)
      expect(await rows(reader, 'workoutSets')).toHaveLength(1)
      // Hijo después del padre.
      const reader2 = await openDevice('sc5r2' + pageSize)
      await pullAll(reader2, server, pageSize)
      expect(await rows(reader2, 'workouts')).toHaveLength(1)
      expect(await rows(reader2, 'workoutSets')).toHaveLength(2)
    }
  }, 30_000)

  it('SC6: borrar, revivir, borrar, revivir', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('sc6a')
    const b = await openDevice('sc6b')
    const c = await openDevice('sc6c')
    await addWorkoutWithSets(a, '216')
    setClock(a, 1)
    await sync(a, server)
    await pullAll(b, server)
    await pullAll(c, server)
    await deleteWorkoutLocally(b, 10)
    await sync(b, server)
    await sync(a, server)
    expect(await rows(a, 'workouts')).toEqual([])
    // C sigue offline con el padre vivo: edita un hijo a 20 s y revive el entreno.
    setClock(c, 20)
    await c.db.table('workoutSets').update(1, { weightKg: 101 })
    await sync(c, server)
    await sync(b, server)
    await sync(a, server)
    for (const d of [a, b, c]) await sync(d, server)
    for (const d of [a, b, c]) expect(await rows(d, 'workouts')).toHaveLength(1)
    await deleteWorkoutLocally(b, 30)
    await sync(b, server)
    await sync(a, server)
    expect(await rows(a, 'workouts')).toEqual([])
    setClock(c, 40)
    await c.db.table('workoutSets').update(2, { weightKg: 102 })
    await sync(c, server)
    await sync(b, server)
    await sync(a, server)
    for (const d of [a, b, c]) await sync(d, server)
    for (const d of [a, b, c]) {
      expect(await rows(d, 'workouts')).toHaveLength(1)
      const visible = await rows(d, 'workoutSets')
      expect(visible.find((r) => r.setNumber === 2)?.weightKg).toBe(102)
      expect(await liveOutbox(d)).toEqual([])
    }
  }, 30_000)

  it('SC7: el único teléfono con contenido del padre es el que lo borró; revive al llegar la edición del hijo', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('sc7a')
    await addWorkoutWithSets(a, '217')
    setClock(a, 1)
    await sync(a, server)
    await deleteWorkoutLocally(a, 10)
    await sync(a, server)
    // Otra edición del hijo llega al servidor sin que ese otro teléfono tenga el padre.
    const serverRecord = server.record(ACCOUNT_A, 'workoutSets', ((await rows(a, 'workoutSets')).length ? '' : '00000000-0000-4000-8000-000000000218'))
    // El uid real del set 1:
    const states = (await a.db.table('syncState').toArray()) as SyncStateRow[]
    const parked = states.find((s) => s.parkedLocal?.tableName === 'workoutSets')
    expect(parked?.parkedLocal).toBeDefined()
    const setUid = parked!.parkedLocal!.recordKey
    const pushRow: SyncPushRow = {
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
      device: 'other',
      send_id: 'sc7-edit',
    }
    server.push(ACCOUNT_A, [pushRow])
    void serverRecord
    await sync(a, server)
    await sync(a, server)
    expect(await rows(a, 'workouts')).toHaveLength(1)
    expect((await rows(a, 'workoutSets')).find((r) => r.uid === setUid)?.weightKg).toBe(123)
    expect(await liveOutbox(a)).toEqual([])
  }, 30_000)

  it('SC8: un teléfono nuevo baja padre muerto e hijos ocultos sin revivirlo; cuando el padre vuelve, aparecen los hijos', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('sc8a')
    await addWorkoutWithSets(a, '218')
    setClock(a, 1)
    await sync(a, server)
    await deleteWorkoutLocally(a, 10)
    await sync(a, server)
    const fresh = await openDevice('sc8fresh')
    await pullAll(fresh, server)
    expect(await rows(fresh, 'workouts')).toEqual([])
    expect(await rows(fresh, 'workoutSets')).toEqual([])
    expect(await liveOutbox(fresh)).toEqual([])
    const states = (await fresh.db.table('syncState').toArray()) as SyncStateRow[]
    expect(states.filter((s) => s.pendingChild).length).toBe(2)
    // El padre vuelve desde el servidor (otro teléfono con contenido).
    const parent: SyncPushRow = {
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
      device: 'other',
      send_id: 'sc8-parent-back',
    }
    server.push(ACCOUNT_A, [parent])
    await pullAll(fresh, server)
    expect(await rows(fresh, 'workouts')).toHaveLength(1)
    expect(await rows(fresh, 'workoutSets')).toHaveLength(2)
    expect(await liveOutbox(fresh)).toEqual([])
  }, 30_000)

  it('SC9: entreno vinculado a rutina borrada conserva su hora, no se sube por el vínculo y lo recupera cuando la rutina vuelve', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('sc9a')
    const b = await openDevice('sc9b')
    const c = await openDevice('sc9c')
    await addRoutineWithDayItems(a)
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
    await sync(a, server)
    await pullAll(b, server)
    await pullAll(c, server)
    const before = (await rows(c, 'workouts'))[0]
    const beforeTs = before.updatedAt
    await deleteRoutineLocally(a, 10)
    await sync(a, server)
    // C desvincula al bajar el borrado, conserva su hora y no encola nada del entreno.
    await pullAll(c, server)
    const unlinked = (await rows(c, 'workouts'))[0]
    expect(unlinked.routineId).toBeNull()
    expect(unlinked.routineDayId).toBeNull()
    expect(unlinked.updatedAt).toBe(beforeTs)
    expect((await liveOutbox(c)).some((e) => e.tableName === 'workouts')).toBe(false)
    // B sigue offline con la rutina viva: edita un ítem a 25 s y con eso vuelve la rutina.
    setClock(b, 25)
    await b.db.table('routineItems').update(10000, { targetReps: 10 })
    await sync(b, server)
    await sync(a, server)
    await pullAll(b, server)
    await pullAll(c, server)
    for (const d of [b, c]) {
      const linked = (await rows(d, 'workouts'))[0]
      expect(linked.routineId).toBe(10000)
      expect(linked.routineDayId).toBe(10000)
      expect(linked.updatedAt).toBe(beforeTs)
    }
  }, 30_000)
})

describe('regresiones minimizadas del modelo de convergencia S10', () => {
  it('regresión semilla 5000: un hijo bloqueado por padre ausente pasa a pendingChild al llegar el tombstone del padre y no queda trabado', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const dev = await openDevice('reg5000')
    const workoutUid = '00000000-0000-4000-8000-000000000501'
    const journalUid = '00000000-0000-4000-8000-000000000502'
    server.push(ACCOUNT_A, [
      makeWire('sessionJournals', journalUid, {
        uid: journalUid,
        workoutUid,
        energy: 4,
        sleep: 3,
        mood: 4,
        soreness: 2,
        createdAt: at(1),
        updatedAt: at(1),
      }, { uid: journalUid, client_updated_at: at(1) }),
    ])
    await pullAll(dev, server, 1)
    const retriesAfterOrphan = ((await dev.db.table('syncState').toArray()) as SyncStateRow[]).filter(
      (row) => row.pullRetry,
    )
    expect(retriesAfterOrphan).toHaveLength(1)
    expect(retriesAfterOrphan[0].pullRetry?.reason).toBe('missing_parent')
    // Llega el tombstone del padre: el hijo debe moverse a pendingChild, no quedarse bloqueado en pullRetry.
    server.push(ACCOUNT_A, [
      makeWire('workouts', workoutUid, {}, {
        uid: workoutUid,
        deleted: true,
        deleted_at: at(2),
        client_updated_at: at(2),
        data: {},
      }),
    ])
    await pullAll(dev, server, 1)
    const states = (await dev.db.table('syncState').toArray()) as SyncStateRow[]
    expect(states.filter((row) => row.pullRetry)).toEqual([])
    expect(states.filter((row) => row.pendingChild)).toHaveLength(1)
    // El padre vuelve después: el diario reaparece.
    server.push(ACCOUNT_A, [
      makeWire('workouts', workoutUid, {
        uid: workoutUid,
        startedAt: at(1),
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2026-12-30',
        notes: 'vuelve',
        updatedAt: at(3),
      }, { uid: workoutUid, client_updated_at: at(3) }),
    ])
    await pullAll(dev, server, 1)
    expect(await rows(dev, 'workouts')).toHaveLength(1)
    expect(await rows(dev, 'sessionJournals')).toHaveLength(1)
    expect(((await dev.db.table('syncState').toArray()) as SyncStateRow[]).filter((row) => row.pullRetry)).toEqual([])
  }, 30_000)

  it('regresión semilla 706: un id local referenciado por un tombstone no se reutiliza y el día viejo no cuelga de la rutina nueva', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const dev = await openDevice('reg706')
    const oldRoutine = '00000000-0000-4000-8000-000000000601'
    const oldDay = '00000000-0000-4000-8000-000000000602'
    const newRoutine = '00000000-0000-4000-8000-000000000603'
    await seedLocal(dev.db, 'routines', [
      { id: 10000, uid: oldRoutine, slug: 'vieja', title: 'Vieja', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: true, updatedAt: at(0) },
    ])
    await seedLocal(dev.db, 'routineDays', [
      { id: 10000, uid: oldDay, routineId: 10000, dayIndex: 0, name: 'Día viejo', updatedAt: at(0) },
    ])
    server.push(ACCOUNT_A, [
      makeWire('routines', oldRoutine, {}, {
        uid: oldRoutine,
        deleted: true,
        deleted_at: at(2),
        client_updated_at: at(2),
        data: {},
      }),
      makeWire('routines', newRoutine, {
        uid: newRoutine,
        slug: 'nueva',
        title: 'Nueva',
        objective: 'fuerza',
        level: 'principiante',
        description: '',
        daysCount: 0,
        isCustom: true,
        createdAt: at(3),
        updatedAt: at(3),
      }, { uid: newRoutine, client_updated_at: at(3) }),
    ])
    await pullAll(dev, server)
    const routines = await rows(dev, 'routines')
    expect(routines.map((row) => row.uid)).toEqual([newRoutine])
    expect(routines[0].id).not.toBe(10000)
    expect(await rows(dev, 'routineDays')).toEqual([])
    const parked = ((await dev.db.table('syncState').toArray()) as SyncStateRow[]).filter(
      (row) => row.parkedLocal?.recordKey === oldDay,
    )
    expect(parked).toHaveLength(1)
  }, 30_000)

  it('regresión semilla 1322: editar un entreno desvinculado conserva el vínculo en el cable y lo recupera al volver la rutina', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const dev = await openDevice('reg1322')
    const routineUid = '00000000-0000-4000-8000-000000000701'
    const dayUid = '00000000-0000-4000-8000-000000000702'
    const workoutUid = '00000000-0000-4000-8000-000000000703'
    server.push(ACCOUNT_A, [
      makeWire('routines', routineUid, {
        uid: routineUid,
        slug: 'mia',
        title: 'Mía',
        objective: 'fuerza',
        level: 'principiante',
        description: '',
        daysCount: 1,
        isCustom: true,
        createdAt: at(0),
        updatedAt: at(0),
      }, { uid: routineUid, client_updated_at: at(0) }),
      makeWire('routineDays', dayUid, {
        uid: dayUid,
        routineUid,
        dayIndex: 0,
        name: 'Día A',
        updatedAt: at(0),
      }, { uid: dayUid, client_updated_at: at(0) }),
      makeWire('workouts', workoutUid, {
        uid: workoutUid,
        startedAt: at(0),
        finishedAt: null,
        routineUid,
        routineDayUid: dayUid,
        localDate: '2026-12-30',
        notes: 'original',
        updatedAt: at(0),
      }, { uid: workoutUid, client_updated_at: at(0) }),
    ])
    await pullAll(dev, server)
    const linked = (await rows(dev, 'workouts'))[0]
    expect(linked.routineId).toBe(10000)
    expect(linked.routineDayId).toBe(10000)
    // La rutina se borra en otro teléfono: acá se desvincula sin subir ni cambiar la hora.
    server.push(ACCOUNT_A, [
      makeWire('routines', routineUid, {}, {
        uid: routineUid,
        deleted: true,
        deleted_at: at(10),
        client_updated_at: at(10),
        data: {},
      }),
    ])
    await pullAll(dev, server)
    const unlinked = (await rows(dev, 'workouts'))[0]
    expect(unlinked.routineId).toBeNull()
    expect(unlinked.routineDayId).toBeNull()
    expect(unlinked.updatedAt).toBe(at(0))
    // Usuario edita el entreno mientras la rutina está borrada: el cable conserva el vínculo.
    setClock(dev, 30)
    await dev.db.table('workouts').update(1, { notes: 'editado sin rutina' })
    await sync(dev, server)
    const storedWorkout = server.record(ACCOUNT_A, 'workouts', workoutUid)
    expect(storedWorkout?.data.notes).toBe('editado sin rutina')
    expect(storedWorkout?.data.routineUid).toBe(routineUid)
    expect(storedWorkout?.data.routineDayUid).toBe(dayUid)
    // La rutina vuelve remotamente: el vínculo local se recupera con la hora del entreno intacta.
    server.push(ACCOUNT_A, [
      makeWire('routines', routineUid, {
        uid: routineUid,
        slug: 'mia',
        title: 'Mía',
        objective: 'fuerza',
        level: 'principiante',
        description: '',
        daysCount: 1,
        isCustom: true,
        createdAt: at(0),
        updatedAt: at(40),
      }, { uid: routineUid, client_updated_at: at(40) }),
    ])
    await pullAll(dev, server)
    const relinked = (await rows(dev, 'workouts'))[0]
    const routine = (await rows(dev, 'routines'))[0]
    const day = (await rows(dev, 'routineDays'))[0]
    expect(relinked.routineId).toBe(routine.id)
    expect(relinked.routineDayId).toBe(day.id)
    expect(relinked.updatedAt).toBe(at(30))
  }, 30_000)

  it('regresión S10: un stale a un renacimiento con igual hora asienta la entrada sin resetear cursores', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 200_000) })
    const a = await openDevice('stalea')
    const b = await openDevice('staleb')
    const { workout } = await addWorkoutWithSets(a, '801')
    const wuid = workout.uid as string
    setClock(a, 1)
    await sync(a, server)
    await pullAll(b, server)
    const setUid = (await rows(a, 'workoutSets')).find((row) => row.setNumber === 2)!.uid as string
    await deleteWorkoutLocally(b, 10)
    await sync(b, server)
    await pullAll(a, server)
    await b.db.table('syncCursors').count()
    const childEdit: SyncPushRow = {
      table: 'workoutSets',
      record_key: setUid,
      uid: setUid,
      data: {
        uid: setUid,
        workoutUid: wuid,
        exerciseId: 5,
        setNumber: 2,
        weightKg: 131,
        reps: 5,
        completed: true,
        isWarmup: false,
        createdAt: at(0),
        updatedAt: at(30),
      },
      deleted: false,
      client_updated_at: at(30),
      device: 'other',
      send_id: 'stale-revival-child',
    }
    server.push(ACCOUNT_A, [childEdit])
    await sync(a, server)
    // B baja la misma edición y deduce el mismo renacimiento con la misma hora exacta.
    await pullAll(b, server)
    const bPending = (await b.db.table('syncOutbox').toArray() as SyncOutboxRow[]).find(
      (entry) => entry.tableName === 'workouts' && entry.op === 'upsert',
    )
    expect(bPending?.clientUpdatedAt).toBe(at(30))
    await sync(a, server)
    expect((await server.record(ACCOUNT_A, 'workouts', wuid))?.deleted).toBe(false)
    const cursorsBefore = await b.db.table('syncCursors').toArray()
    const bPush = await transportOf(b, server).push.push()
    expect(bPush.status).toBe('done')
    const bEntry = (await b.db.table('syncOutbox').toArray() as SyncOutboxRow[]).find(
      (entry) => entry.tableName === 'workouts',
    )
    expect(bEntry?.status).toBe('sent')
    const bState = ((await b.db.table('syncState').toArray()) as SyncStateRow[]).find(
      (row) => row.key === 'state',
    )
    expect(bState?.pullResetTables ?? []).toEqual([])
    expect(await b.db.table('syncCursors').toArray()).toEqual(cursorsBefore)
  }, 30_000)

  it('regresión S10: un hijo con reloj futuro recortado por el servidor no revive al padre borrado al bajar el borrado propio', async () => {
    const serverNow = { ms: START + 200_000 }
    const server = new FakeSyncServer({ now: () => new Date(serverNow.ms) })
    const a = await openDevice('futurea')
    const b = await openDevice('futureb')
    const { workout } = await addWorkoutWithSets(a, '901')
    const wuid = workout.uid as string
    setClock(a, 1)
    await sync(a, server)

    // B edita una serie con su reloj 800 s en el futuro; el servidor recorta la hora
    // del envío a 200 s pero conserva el updatedAt crudo dentro de data.
    setClock(b, 1000)
    await pullAll(b, server)
    await b.db.table('workoutSets').put({
      ...(await rows(b, 'workoutSets')).find((row) => row.setNumber === 2)!,
      weightKg: 90,
      updatedAt: at(1000),
    })
    await sync(b, server)

    setClock(a, 250)
    await pullAll(a, server)
    const pulledSet = (await rows(a, 'workoutSets')).find((row) => row.setNumber === 2)
    // T4h (S10): la única hora local tras aplicar la fila es la efectiva del servidor
    // (200 s); el updatedAt crudo de 1000 s que viajaba en data no se conserva.
    expect(pulledSet?.updatedAt).not.toBe(at(1000))
    expect(Date.parse(pulledSet?.updatedAt as string)).toBeGreaterThanOrEqual(Date.parse(at(200)))
    expect(Date.parse(pulledSet?.updatedAt as string)).toBeLessThan(Date.parse(at(201)))

    // A borra el entreno; el servidor recorta el borrado a 300 s (después del hijo
    // recortado a 200 s): el borrado debe ganar y no renacer el padre.
    await deleteWorkoutLocally(a, 1100)
    serverNow.ms = START + 300_000
    await sync(a, server)
    expect(await rows(a, 'workouts')).toHaveLength(0)
    const revived = ((await a.db.table('syncOutbox').toArray()) as SyncOutboxRow[]).find(
      (entry) => entry.tableName === 'workouts' && entry.revival === true,
    )
    expect(revived).toBeUndefined()
    expect((await server.record(ACCOUNT_A, 'workouts', wuid))?.deleted).toBe(true)
  }, 30_000)
})
