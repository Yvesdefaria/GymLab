// Propósito: reproducir el defecto de ids locales reutilizados (S11): borrar el último entreno/rutina/alimento y crear otro reutiliza el número interno; los hijos deben subir y converger ligados a la fila nueva, nunca a la oculta.
// Cubre: F150 T4f (S11, L13) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/reusedLocalId.test.ts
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
import type { SyncOutboxRow, SyncPushRow } from '@/domain/sync'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import { ACCOUNT_A } from '../../../helpers/sincronizacion/pullFixtures'

const START = Date.parse('2026-12-30T12:00:00.000Z')
const session = {
  userId: ACCOUNT_A,
  email: 'reuse@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}

interface Phone { db: GymLabDB; clock: number; name: string }

const openPhone = async (name: string): Promise<Phone> => {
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
    await db.table('routines').bulkPut([
      { id: 1, slug: 'full-body', title: 'Full body', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: false, updatedAt: '2025-01-01T00:00:00.000Z' },
    ])
    await db.table('routineDays').bulkPut([
      { id: 10, routineId: 1, dayIndex: 0, name: 'Día A', updatedAt: '2025-01-01T00:00:00.000Z' },
    ])
  })
  await db.table('syncOutbox').clear()
  await db.table('syncTombstones').clear()
  return { db, clock: START, name }
}

const setTime = (phone: Phone, ms = 0): void => {
  phone.clock = START + ms
  vi.setSystemTime(new Date(phone.clock))
}

const syncPhone = async (phone: Phone, server: FakeSyncServer, pageSize = 500): Promise<void> => {
  setTime(phone)
  vi.setSystemTime(new Date(phone.clock))
  const deps = {
    db: phone.db,
    getSession: async () => session,
    isSessionValid: () => true,
    isActiveWorkout: () => false,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    accountsEnabled: () => true,
    now: () => new Date(phone.clock),
    ownerId: 'id-' + phone.name,
  }
  const push = await createPushEngine({
    ...deps,
    transport: { async push(rows: SyncPushRow[]) { return server.push(ACCOUNT_A, rows) } },
    jitterMs: () => 0,
  }).push()
  expect(push.status, JSON.stringify(push)).toBe('done')
  for (let i = 0; i < 4; i += 1) {
    const pull = await createPullEngine({
      ...deps,
      pageSize,
      transport: { async pull(cursors: Record<string, number>, opts: { limit: number }) { return server.pull(ACCOUNT_A, cursors, opts.limit) } },
    }).pull()
    expect(pull.status).toBe('done')
    if (pull.applied === 0 && pull.kept === 0 && pull.pendingRetries === 0) break
  }
  phone.clock += 1000
  vi.setSystemTime(new Date(phone.clock))
}

const rows = async (phone: Phone, table: string) => (await phone.db.table(table).toArray()) as Array<Record<string, unknown>>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  setAccountsUiEnabledForTests(true)
  vi.setSystemTime(new Date(START))
})
afterEach(() => {
  vi.useRealTimers()
  setAccountsUiEnabledForTests(false)
})

describe('S11 ids locales reutilizados', () => {
  it('borrar el último entreno (id 1) y registrar otro (id 1) sube las series nuevas con el entreno nuevo', async () => {
    const server = new FakeSyncServer({ now: () => new Date(START + 500_000) })
    const a = await openPhone('a')
    const b = await openPhone('b')
    setTime(a)
    const w1 = await a.db.table('workouts').add({ id: 1, startedAt: new Date(a.clock).toISOString(), finishedAt: null, routineId: null, routineDayId: null, localDate: '2026-12-30', notes: 'viejo' } as never)
    expect(w1).toBe(1)
    await a.db.table('workoutSets').add({ id: 1, workoutId: 1, exerciseId: 5, setNumber: 1, weightKg: 80, reps: 5, completed: true, isWarmup: false, createdAt: new Date(a.clock).toISOString() } as never)
    await syncPhone(a, server)
    // Borra con cascada como deleteWorkoutSession (borra series, diario y workout)
    setTime(a, 10_000)
    await a.db.transaction('rw', ['workouts', 'workoutSets', 'sessionJournals'], async () => {
      await a.db.table('workoutSets').where('workoutId').equals(1).delete()
      await a.db.table('sessionJournals').where('workoutId').equals(1).delete()
      await a.db.table('workouts').delete(1)
    })
    setTime(a, 20_000)
    const w2 = await a.db.table('workouts').add({ id: 1, startedAt: new Date(a.clock).toISOString(), finishedAt: null, routineId: null, routineDayId: null, localDate: '2026-12-30', notes: 'nuevo' } as never)
    expect(w2).toBe(1)
    await a.db.table('workoutSets').add({ id: 1, workoutId: 1, exerciseId: 5, setNumber: 1, weightKg: 85, reps: 5, completed: true, isWarmup: false, createdAt: new Date(a.clock).toISOString() } as never)
    await syncPhone(a, server)
    await syncPhone(b, server)
    await syncPhone(a, server)
    const bWorkouts = await rows(b, 'workouts')
    const bSets = await rows(b, 'workoutSets')
    expect(bWorkouts).toHaveLength(1)
    expect(bWorkouts[0].notes).toBe('nuevo')
    expect(bSets).toHaveLength(1)
    expect(bSets[0].weightKg).toBe(85)
    expect(bSets[0].workoutId).toBe(bWorkouts[0].id)
    const stored = server
      .recordsFor(ACCOUNT_A)
      .filter((r) => r.table === 'workoutSets' && !r.deleted && r.data.workoutUid === bWorkouts[0].uid)
    expect(stored).toHaveLength(1)
    // Cola vacía
    const live = ((await rows(a, 'syncOutbox')) as unknown as SyncOutboxRow[]).filter((e) => e.status === 'pending' || e.status === 'failed')
    expect(live).toEqual([])
  })
})
