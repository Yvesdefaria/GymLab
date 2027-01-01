// Propósito: Tras aplicar una fila remota su única hora en el teléfono es la efectiva del servidor (client_updated_at / deleted_at), aunque data.updatedAt traiga un reloj adelantado; un cambio local pendiente conserva su hora hasta que el servidor responde; un reloj atrasado no pierde una edición posterior a la descarga (piso de hora).
// Cubre: F150 T4h (S6 D1, S10, S11, C7, diseño §3.4 y §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/clippedClockRule.test.ts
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
import { ACCOUNT_A } from '../../../helpers/sincronizacion/pullFixtures'

const START = Date.parse('2026-12-30T10:00:00.000Z')
const at = (seconds: number): string => new Date(START + seconds * 1000).toISOString()
type Row = Record<string, unknown>

interface Device {
  id: string
  db: GymLabDB
  clock: number
}

const openDevice = async (id: string): Promise<Device> => {
  const indexedDB = new IDBFactory()
  const options = { indexedDB, IDBKeyRange } as unknown as DexieOptions
  const db = createDb(dbNameFor(ACCOUNT_A), options)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  await db.transaction('rw', ['exercises', 'syncOutbox', 'syncTombstones'], async (tx) => {
    markRestoreTransaction(tx)
    await db.table('exercises').bulkPut([
      { id: 5, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
    ])
  })
  await db.table('syncOutbox').clear()
  await db.table('syncTombstones').clear()
  return { id, db, clock: START }
}

const setClock = (device: Device, seconds: number): void => {
  device.clock = START + seconds * 1000
  vi.setSystemTime(new Date(device.clock))
}

const session = {
  userId: ACCOUNT_A,
  email: 'clock@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}

const enginesOf = (device: Device, server: FakeSyncServer) => ({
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

const sync = async (device: Device, server: FakeSyncServer): Promise<void> => {
  vi.setSystemTime(new Date(device.clock))
  const engines = enginesOf(device, server)
  const push = await engines.push.push()
  expect(push.status, JSON.stringify(push)).toBe('done')
  for (let i = 0; i < 6; i += 1) {
    const pull = await engines.pull().pull()
    expect(pull.status, JSON.stringify(pull)).toBe('done')
    if (i > 0 && pull.applied === 0 && pull.kept === 0) break
  }
}

const pullAll = async (device: Device, server: FakeSyncServer): Promise<void> => {
  vi.setSystemTime(new Date(device.clock))
  for (let i = 0; i < 8; i += 1) {
    const pull = await enginesOf(device, server).pull().pull()
    expect(pull.status, JSON.stringify(pull)).toBe('done')
    if (pull.applied === 0 && pull.kept === 0 && pull.pendingRetries === 0) break
  }
}

const ROWS: number[] = [1, 2]

const addWorkoutWithSets = async (device: Device, suffix: string): Promise<Row> => {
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
  for (const id of ROWS) {
    await device.db.table('workoutSets').add({
      id,
      workoutId: 1,
      exerciseId: 5,
      setNumber: id,
      weightKg: 80 + id,
      reps: 5,
      completed: true,
      isWarmup: false,
      createdAt: at(0),
    } as never)
  }
  return (await device.db.table('workouts').get(1)) as Row
}

const deleteWorkoutLocally = async (device: Device, seconds: number): Promise<void> => {
  setClock(device, seconds)
  await device.db.transaction('rw', ['workouts', 'workoutSets', 'sessionJournals'], async () => {
    await device.db.table('workoutSets').delete(1)
    await device.db.table('workoutSets').delete(2)
    await device.db.table('workouts').delete(1)
  })
}

const editSet = async (device: Device, seconds: number, weightKg: number): Promise<void> => {
  setClock(device, seconds)
  const set = (await device.db.table('workoutSets').toArray() as Row[]).find(
    (row) => row.setNumber === 2,
  )
  if (!set) throw new Error('no hay serie 2 viva para editar')
  await device.db.table('workoutSets').put({ ...set, weightKg } as never)
}

const rows = async (device: Device, table: string): Promise<Row[]> =>
  (await device.db.table(table).toArray()) as Row[]

const workoutState = async (device: Device): Promise<string> => {
  const workouts = await rows(device, 'workouts')
  if (workouts.length === 0) return 'deleted'
  const sets = await rows(device, 'workoutSets')
  return `alive:${workouts[0].updatedAt}:${sets
    .map((row) => `${row.setNumber}=${row.weightKg}@${row.updatedAt}`)
    .sort()
    .join(',')}`
}

const fakeServer = (serverNow: { ms: number }): FakeSyncServer =>
  new FakeSyncServer({ now: () => new Date(serverNow.ms) })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  setAccountsUiEnabledForTests(true)
  vi.setSystemTime(new Date(START))
})

afterEach(() => {
  vi.useRealTimers()
  setAccountsUiEnabledForTests(false)
})

describe('S10/C7: una sola hora por fila tras aplicar (la efectiva del servidor)', () => {
  it('A adelantado una hora borra a las 10:00 (crudo 11:00) y B edita a las 10:10: el entreno vuelve en ambos y coinciden', async () => {
    const serverNow = { ms: START }
    const server = fakeServer(serverNow)
    const a = await openDevice('a1')
    const b = await openDevice('b1')
    await addWorkoutWithSets(b, '1')
    await sync(b, server)
    // A está una hora adelantado y recibe el entreno.
    a.clock = START + 3600_000
    await pullAll(a, server)
    expect(await rows(a, 'workouts')).toHaveLength(1)

    // 10:00 real: A borra (crudo 11:00, el servidor acepta 10:00).
    serverNow.ms = START + 3600_000
    await deleteWorkoutLocally(a, 3600 + 3600)
    // Mientras está pendiente conserva su propia hora (cruda 11:00).
    expect((await a.db.table('syncTombstones').toArray() as Row[])[0]?.deletedAt).toBe(
      at(7200),
    )
    a.clock = START + 3600_000 + 3600_000
    await sync(a, server)
    expect((await a.db.table('syncTombstones').toArray() as Row[])[0]?.deletedAt).toBe(
      at(3600),
    )

    // 10:10 real: B (reloj correcto, aún sin bajar el borrado) edita una serie y sincroniza.
    serverNow.ms = START + 4200_000
    await editSet(b, 4200, 91)
    await sync(b, server)

    // A a las 10:11 reales baja el cambio: el entreno vuelve (gana lo último).
    serverNow.ms = START + 4260_000
    setClock(a, 4260)
    await sync(a, server)
    await sync(a, server)
    expect(await rows(a, 'workouts')).toHaveLength(1)
    expect((await a.db.table('syncOutbox').toArray() as SyncOutboxRow[]).filter(
      (entry) => entry.status === 'pending' || entry.status === 'failed',
    )).toHaveLength(0)
    await sync(b, server)
    expect(await workoutState(a)).toBe(await workoutState(b))
    expect(await workoutState(a)).toContain('2=91@')
  }, 30_000)

  it('caso espejo: la edición de B anterior al borrado de A deja el entreno borrado en ambos', async () => {
    const serverNow = { ms: START }
    const server = fakeServer(serverNow)
    const a = await openDevice('a2')
    const b = await openDevice('b2')
    await addWorkoutWithSets(b, '2')
    await sync(b, server)
    a.clock = START + 3600_000
    await pullAll(a, server)

    // 10:00 real: B edita una serie.
    setClock(b, 3600)
    await editSet(b, 3600, 88)
    await sync(b, server)

    // 10:10 real: A (una hora adelantado) borra; el servidor acepta 10:10.
    serverNow.ms = START + 4200_000
    await deleteWorkoutLocally(a, 4200 + 3600)
    await sync(a, server)

    await sync(b, server)
    await sync(a, server)
    expect(await workoutState(a)).toBe('deleted')
    expect(await workoutState(b)).toBe('deleted')
  }, 30_000)

  it('teléfono atrasado una hora: borra a las 10:00 (crudo 09:00) y la edición de B a las 10:10 recupera el entreno', async () => {
    const serverNow = { ms: START }
    const server = fakeServer(serverNow)
    const a = await openDevice('a3')
    const b = await openDevice('b3')
    await addWorkoutWithSets(b, '3')
    await sync(b, server)
    a.clock = START - 3600_000
    await pullAll(a, server)

    serverNow.ms = START
    await deleteWorkoutLocally(a, -3600)
    await sync(a, server)
    const stone = (await a.db.table('syncTombstones').toArray() as Row[])[0]
      ?.deletedAt as string
    // El piso de hora la deja 1 ms por encima de la fila bajada, no en la hora atrasada.
    expect(Date.parse(stone)).toBeGreaterThan(Date.parse(at(0)))
    expect(Date.parse(stone)).toBeLessThan(Date.parse(at(1)))

    serverNow.ms = START + 600_000
    await editSet(b, 600, 92)
    await sync(b, server)

    serverNow.ms = START + 660_000
    setClock(a, 660 - 3600)
    await sync(a, server)
    expect(await rows(a, 'workouts')).toHaveLength(1)
    await sync(b, server)
    expect(await workoutState(a)).toBe(await workoutState(b))
  }, 30_000)

  it('dos teléfonos adelantados distinto: el borrado a las 10:00 (crudo 11:00) y la edición a las 10:05 (crudo 12:05) convergen', async () => {
    const serverNow = { ms: START }
    const server = fakeServer(serverNow)
    const a = await openDevice('a4')
    const b = await openDevice('b4')
    await addWorkoutWithSets(a, '4')
    setClock(a, 0)
    await sync(a, server)
    b.clock = START + 7200_000
    await pullAll(b, server)

    serverNow.ms = START
    await deleteWorkoutLocally(a, 3600)
    await sync(a, server)

    serverNow.ms = START + 300_000
    await editSet(b, 300 + 7200, 93)
    await sync(b, server)

    serverNow.ms = START + 330_000
    setClock(a, 330 + 3600)
    await sync(a, server)
    await sync(b, server)
    expect(await rows(a, 'workouts')).toHaveLength(1)
    expect(await workoutState(a)).toBe(await workoutState(b))
    expect(await workoutState(a)).toContain('2=93@')
  }, 30_000)

  it('una fila propia aceptada con hora recortada y bajada de vuelta toma la hora efectiva del servidor', async () => {
    const serverNow = { ms: START }
    const server = fakeServer(serverNow)
    const a = await openDevice('a5')
    // Reloj una hora adelantado: la fila nace con 11:00 crudo y el servidor acepta 10:00.
    setClock(a, 3600)
    await addWorkoutWithSets(a, '5')
    expect((await rows(a, 'workouts'))[0].updatedAt).toBe(at(3600))
    await sync(a, server)
    // Al volver del servidor, la única hora local es la efectiva (10:00).
    expect((await rows(a, 'workouts'))[0].updatedAt).toBe(at(0))
    for (const set of await rows(a, 'workoutSets')) {
      const ms = Date.parse(set.updatedAt as string)
      expect(ms).toBeGreaterThanOrEqual(Date.parse(at(0)))
      expect(ms).toBeLessThan(Date.parse(at(1)))
    }
  }, 30_000)

  it('un reloj atrasado que edita justo después de bajar una fila con hora del servidor igual gana (piso de hora)', async () => {
    const serverNow = { ms: START }
    const server = fakeServer(serverNow)
    const a = await openDevice('a6')
    const b = await openDevice('b6')
    await addWorkoutWithSets(a, '6')
    await sync(a, server)

    // A edita a las 10:10 reales y sube.
    serverNow.ms = START + 600_000
    setClock(a, 600)
    await editSet(a, 600, 94)
    await sync(a, server)

    // B (una hora atrasado) baja la fila: toma la hora del servidor (10:10).
    b.clock = START - 3600_000
    await pullAll(b, server)
    expect(await workoutState(b)).toContain('2=94@' + at(600))

    // B edita de inmediato (su reloj marca 09:11): debe ganar igual.
    serverNow.ms = START + 660_000
    await editSet(b, 660 - 3600, 95)
    await sync(b, server)

    serverNow.ms = START + 700_000
    setClock(a, 700)
    await sync(a, server)
    expect(await workoutState(a)).toContain('2=95@')
    expect(await workoutState(a)).toBe(await workoutState(b))
  }, 30_000)

  it('filas por día: la fila bajada toma la hora efectiva y conserva su clave localDate', async () => {
    const serverNow = { ms: START }
    const server = fakeServer(serverNow)
    const a = await openDevice('a7')
    const b = await openDevice('b7')
    setClock(a, 0)
    await a.db.table('bodyWeight').add({
      id: 1,
      localDate: '2026-12-30',
      weightKg: 81,
      createdAt: at(0),
      updatedAt: at(0),
      uid: '00000000-0000-4000-8000-000000000701',
    } as never)
    await sync(a, server)
    // B adelantado dos días corrige el peso: crudo +2 días, servidor acepta su ahora.
    serverNow.ms = START + 500_000
    b.clock = START + 500_000 + 2 * 86_400_000
    await pullAll(b, server)
    const bw = (await rows(b, 'bodyWeight'))[0]
    await b.db.table('bodyWeight').put({ ...bw, weightKg: 82 } as never)
    await sync(b, server)

    serverNow.ms = START + 600_000
    setClock(a, 600)
    await pullAll(a, server)
    const pulled = (await rows(a, 'bodyWeight'))[0]
    expect(pulled.localDate).toBe('2026-12-30')
    expect(pulled.weightKg).toBe(82)
    expect(pulled.updatedAt).toBe(at(500))
  }, 30_000)

  it('la marca de origen remoto usa la hora efectiva y la captura local la limpia', async () => {
    const serverNow = { ms: START }
    const server = fakeServer(serverNow)
    const a = await openDevice('a8')
    const b = await openDevice('b8')
    await addWorkoutWithSets(a, '8')
    // A adelantado sube el entreno: crudo 11:00, efectivo 10:00.
    a.clock = START + 3600_000
    await sync(a, server)

    setClock(b, 60)
    await pullAll(b, server)
    const states = (await b.db.table('syncState').toArray()) as SyncStateRow[]
    const marks = states.filter((row) => row.key.startsWith('origin:'))
    expect(marks.length).toBeGreaterThan(0)
    expect(marks.every((row) => row.remoteUpdatedAt === at(0))).toBe(true)
    expect((await rows(b, 'workouts'))[0].updatedAt).toBe(at(0))

    // Editar localmente mueve la hora y borra la marca de origen.
    serverNow.ms = START + 700_000
    await editSet(b, 700, 96)
    const editedSet = (await rows(b, 'workoutSets')).find((row) => row.setNumber === 2)
    const after = (await b.db.table('syncState').toArray()) as SyncStateRow[]
    expect(
      after.some((row) => row.key === `origin:workoutSets:${encodeURIComponent(editedSet?.uid as string)}`),
    ).toBe(false)
    expect(editedSet?.updatedAt).toBe(at(700))
  }, 30_000)
})
