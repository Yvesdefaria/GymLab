// Propósito: Atomicidad y ciclo de vida de la bajada U5: página+filas+cursor en una transacción (fallo a mitad no deja nada), app cerrada entre páginas, cambio de cuenta/cierre de sesión/reset/restauración entre páginas, entreno activo frena todo, aplicar dos veces no cambia nada y PRs derivados se recalculan solo para lo afectado de forma idempotente.
// Cubre: F150 U5 (S5, diseño §4.4, §4.5, §5, §8 fila U5 y S8) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullPersistence.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import {
  ACCOUNT_A,
  SESSION_A,
  SESSION_B,
  T0,
  T1,
  cursorOf,
  makePull,
  makeWire,
  nextUid,
  openAccount,
  outboxRows,
  pullTo,
  pushRemote,
  retryRows,
  rowsOf,
  seedLocal,
  server,
  setWire,
  tombstoneRows,
  transportFor,
  weightWire,
  workoutWire,
} from '../../../helpers/sincronizacion/pullFixtures'
import { openDbWithHooks } from '../../../helpers/sincronizacion/syncDb'
import {
  beginRestoreActivity,
  endRestoreActivity,
  isRestoreInProgress,
} from '@/data/repositories/dexie/syncMarks'

const tblNames = [
  'workouts',
  'workoutSets',
  'routines',
  'routineDays',
  'routineItems',
  'bodyWeight',
  'profile',
  'bodyMeasurements',
  'skinfolds',
  'dailySteps',
  'mealEntries',
  'foods',
  'sessionJournals',
  'benchmarkResults',
  'periodizationPlans',
  'workoutTemplates',
  'supplements',
  'achievementClaims',
  'activeProgram',
  'exerciseNotes',
  'meta',
]

const snapshotData = async (db: GymLabDB) => {
  const snapshot: Record<string, unknown> = {}
  for (const table of tblNames) {
    const rows = await rowsOf(db, table)
    snapshot[table] = rows
      .map((row) => JSON.stringify(row))
      .sort()
  }
  snapshot.syncOutbox = (await outboxRows(db)).map((row) => JSON.stringify(row)).sort()
  snapshot.syncTombstones = (await tombstoneRows(db)).map((row) => JSON.stringify(row)).sort()
  snapshot.syncCursors = ((await db.table('syncCursors').toArray()) as Array<Record<string, unknown>>)
    .map((row) => JSON.stringify(row))
    .sort()
  return snapshot
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await (await import('../../../helpers/sincronizacion/syncDb')).closeOpened()
})

describe('transacción de página y cierre de app', () => {
  it('si falla una escritura se revierte toda la página (filas, reintentos y cursor)', async () => {
    const db = await openAccount()
    const srv = server()
    const workoutUid = nextUid()
    pushRemote(srv, [
      workoutWire(workoutUid, { uid: workoutUid }),
      weightWire('2026-12-01', 80),
    ])
    const originalPut = IDBObjectStore.prototype.put
    let failWeight = true
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof originalPut>) {
      if (failWeight && this.name === 'bodyWeight') {
        failWeight = false
        throw new DOMException('sin espacio', 'QuotaExceededError')
      }
      return originalPut.apply(this, args)
    }
    try {
      const result = await pullTo(srv, { db }).pull()
      expect(result.status).toBe('retry')
      expect(result.errorCode).toBe('apply_failed')
    } finally {
      IDBObjectStore.prototype.put = originalPut
    }
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await rowsOf(db, 'bodyWeight')).toEqual([])
    expect(await cursorOf(db, 'workouts')).toBe(0)
    expect(await cursorOf(db, 'bodyWeight')).toBe(0)
    expect(await retryRows(db)).toEqual([])

    const retry = await pullTo(srv, { db }).pull()
    expect(retry.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect(await rowsOf(db, 'bodyWeight')).toHaveLength(1)
    expect(await cursorOf(db, 'workouts')).toBeGreaterThan(0)
  })

  it('cerrar la app entre páginas deja cada página completa y al reabrir continúa sin perder ni duplicar', async () => {
    let db = await openAccount()
    const srv = server()
    pushRemote(srv, [weightWire('2026-12-01', 80)])
    const wUid = nextUid()
    pushRemote(srv, [workoutWire(wUid, { uid: wUid })])
    pushRemote(srv, [weightWire('2026-12-02', 79)])
    // Las dos primeras filas usan uids distintos: aplicar una por página y cerrar.
    const first = await pullTo(srv, { db, pageSize: 1, maxPages: 1 }).pull()
    expect(first.status).toBe('done')
    expect(first.pages).toBe(1)
    db.close()
    db = await openDbWithHooks(dbNameFor(ACCOUNT_A))
    expect(await rowsOf(db, 'bodyWeight')).toHaveLength(1)
    expect(await rowsOf(db, 'workouts')).toEqual([])

    const second = await pullTo(srv, { db, pageSize: 1, maxPages: 1 }).pull()
    expect(second.status).toBe('done')
    expect(second.pages).toBe(1)
    db.close()
    db = await openDbWithHooks(dbNameFor(ACCOUNT_A))
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)

    const third = await pullTo(srv, { db, pageSize: 1 }).pull()
    expect(third.status).toBe('done')
    expect((await rowsOf(db, 'bodyWeight')).map((r) => r.localDate).sort()).toEqual([
      '2026-12-01',
      '2026-12-02',
    ])
    expect(await retryRows(db)).toEqual([])
  })

  it('cierre de app antes de aplicar la página: no queda nada a medias y el siguiente ciclo aplica todo', async () => {
    let db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    pushRemote(srv, [weightWire('2026-12-01', 80), workoutWire(wUid, { uid: wUid })])
    const failed = await pullTo(srv, {
      db,
      beforePageApply: () => {
        db.close()
      },
    }).pull()
    expect(failed.status).toBe('retry')
    db = await openDbWithHooks(dbNameFor(ACCOUNT_A))
    expect(await rowsOf(db, 'bodyWeight')).toEqual([])
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await cursorOf(db, 'bodyWeight')).toBe(0)
    const ok = await pullTo(srv, { db }).pull()
    expect(ok.status).toBe('done')
    expect(await rowsOf(db, 'bodyWeight')).toHaveLength(1)
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
  })
})

describe('cambios de contexto entre páginas', () => {
  it('cierre de sesión, cambio de cuenta, reset o restauración entre páginas detienen el ciclo sin tocar la página nueva', async () => {
    for (const scenario of ['signout', 'switch', 'reset', 'restore'] as const) {
      const db = await openAccount()
      const srv = server()
      const w1 = nextUid()
      const w2 = nextUid()
      pushRemote(srv, [workoutWire(w1, { uid: w1 })])
      pushRemote(srv, [workoutWire(w2, { uid: w2 })])
      let session: typeof SESSION_A | null = SESSION_A
      let reset = false
      const engine = makePull(db, transportFor(srv), {
        getSession: async () => {
          if (scenario === 'switch') return session === SESSION_A ? SESSION_A : SESSION_B
          return session
        },
        isResetInProgress: () => reset,
        ...(scenario === 'restore' ? { isRestoreInProgress } : {}),
        pageSize: 1,
        beforePageApply: (_rows, pageIndex) => {
          if (pageIndex !== 1) return
          if (scenario === 'signout') session = null
          if (scenario === 'switch') session = SESSION_B
          if (scenario === 'reset') reset = true
          if (scenario === 'restore') beginRestoreActivity()
        },
      })
      const result = await engine.pull()
      expect(result.status, scenario).toBe('deferred')
      expect(result.reason, scenario).toBe(
        scenario === 'signout'
          ? 'session_missing'
          : scenario === 'switch'
            ? 'session_mismatch'
            : scenario === 'reset'
              ? 'reset_in_progress'
              : 'restore_in_progress',
      )
      const workouts = await rowsOf(db, 'workouts')
      expect(workouts.map((w) => w.uid), scenario).toEqual([w1])
      expect(result.pages, scenario).toBe(1)
      if (scenario === 'restore') endRestoreActivity()
      await (await import('../../../helpers/sincronizacion/syncDb')).closeOpened()
    }
  })

  it('con entreno activo o en solo lectura no se llama al transporte ni se aplica nada', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    pushRemote(srv, [workoutWire(wUid, { uid: wUid })])
    let calls = 0
    const base = transportFor(srv)
    const transport = {
      async pull(cursors: Record<string, number>, options: { limit: number; userId: string }) {
        calls += 1
        return base.pull(cursors, options)
      },
    }
    const active = await makePull(db, transport, { isActiveWorkout: () => true }).pull()
    expect(active.status).toBe('deferred')
    expect(active.reason).toBe('active_workout')
    const readOnly = await makePull(db, transport, { isReadOnly: () => true }).pull()
    expect(readOnly.status).toBe('deferred')
    expect(readOnly.reason).toBe('read_only')
    expect(calls).toBe(0)
    expect(await rowsOf(db, 'workouts')).toEqual([])
  })
})

describe('idempotencia y derivados', () => {
  it('aplicar la misma página dos veces no cambia nada', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid }),
      weightWire('2026-12-01', 80),
      makeWire('profile', '1', { displayName: 'Ana', weeklyGoal: 3, createdAt: T0, updatedAt: T0 }),
      makeWire('meta', 'profileName', { key: 'profileName', value: 'Ana', updatedAt: T0 }),
    ])
    const first = await pullTo(srv, { db }).pull()
    expect(first.status).toBe('done')
    const before = await snapshotData(db)
    await db.table('syncCursors').clear()
    const state = (await db.table('syncState').get('state')) as Record<string, unknown>
    await db.table('syncState').put({ ...state, pullTraversal: {} } as never)
    const second = await pullTo(srv, { db }).pull()
    expect(second.status).toBe('done')
    expect(await snapshotData(db)).toEqual(before)
  })

  it('una edición local concurrente mientras se aplica la página no se pisa', async () => {
    const db = await openAccount()
    const uid = nextUid()
    await seedLocal(db, 'workouts', [
      { id: 1, uid, startedAt: T0, finishedAt: null, routineId: null, routineDayId: null, localDate: '2026-12-01', notes: 'antes', updatedAt: T0 },
    ])
    const srv = server()
    pushRemote(srv, [workoutWire(uid, { uid, client_updated_at: T1 }, { notes: 'remoto', updatedAt: T1 })])
    let editPromise: Promise<unknown> | undefined
    const result = await pullTo(srv, {
      db,
      beforePageApply: async () => {
        editPromise = db.table('workouts').update(1, { notes: 'editado-mientras' } as never)
        await Promise.resolve()
      },
    }).pull()
    await editPromise
    expect(result.status).toBe('done')
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts[0].notes).toBe('editado-mientras')
    const outbox = await outboxRows(db)
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({ tableName: 'workouts', recordKey: uid, status: 'pending' })
  })

  it('el borrado remoto de un workout oculta sus series/diario (apartados), recalcula PRs y no sube cascada', async () => {
    const db = await openAccount()
    const workoutUid = nextUid()
    const setUid = nextUid()
    const journalUid = nextUid()
    await seedLocal(db, 'workouts', [
      { id: 1, uid: workoutUid, startedAt: T0, finishedAt: null, routineId: null, routineDayId: null, localDate: '2026-12-01', notes: 'w', updatedAt: T0 },
    ])
    await seedLocal(db, 'workoutSets', [
      { id: 1, uid: setUid, workoutId: 1, exerciseId: 5, setNumber: 1, weightKg: 100, reps: 5, completed: true, createdAt: T0, updatedAt: T0 },
    ])
    await seedLocal(db, 'sessionJournals', [
      { id: 1, uid: journalUid, workoutId: 1, energy: 4, sleep: 3, mood: 4, soreness: 2, createdAt: T0, updatedAt: T0 },
    ])
    await seedLocal(db, 'prs', [{ id: 1, exerciseId: 5, weightKg: 100, reps: 5, date: T0 }])
    const srv = server()
    pushRemote(srv, [
      makeWire('workouts', workoutUid, {}, {
        uid: workoutUid,
        deleted: true,
        deleted_at: T1,
        client_updated_at: T1,
        data: {},
      }),
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await rowsOf(db, 'workoutSets')).toEqual([])
    expect(await rowsOf(db, 'sessionJournals')).toEqual([])
    expect((await rowsOf(db, 'prs')).filter((pr) => pr.exerciseId === 5)).toEqual([])
    expect(await outboxRows(db)).toEqual([])
    const tombs = (await tombstoneRows(db)).map((s) => `${s.tableName}:${s.recordKey}`).sort()
    expect(tombs).toEqual([`workouts:${workoutUid}`])
    const parked = ((await db.table('syncState').toArray()) as Array<Record<string, unknown>>)
      .map((row) => row.parkedLocal as Record<string, unknown> | undefined)
      .filter(Boolean)
    expect(parked.map((item) => item!.recordKey).sort()).toEqual([journalUid, setUid].sort())
  })

  it('recalcula PRs solo para los ejercicios afectados y reaplicar no cambia la fila del PR', async () => {
    const db = await openAccount()
    const w1 = nextUid()
    const w2 = nextUid()
    const setA = nextUid()
    const setB = nextUid()
    await seedLocal(db, 'workouts', [
      { id: 1, uid: w1, startedAt: T0, finishedAt: null, routineId: null, routineDayId: null, localDate: '2026-12-01', notes: 'w1', updatedAt: T0 },
      { id: 2, uid: w2, startedAt: T0, finishedAt: null, routineId: null, routineDayId: null, localDate: '2026-12-02', notes: 'w2', updatedAt: T0 },
    ])
    await seedLocal(db, 'workoutSets', [
      { id: 1, uid: setA, workoutId: 1, exerciseId: 5, setNumber: 1, weightKg: 100, reps: 5, completed: true, createdAt: T0, updatedAt: T0 },
      { id: 2, uid: setB, workoutId: 2, exerciseId: 6, setNumber: 1, weightKg: 50, reps: 5, completed: true, createdAt: T0, updatedAt: T0 },
    ])
    await seedLocal(db, 'prs', [
      { id: 1, exerciseId: 5, weightKg: 100, reps: 5, date: T0 },
      { id: 2, exerciseId: 6, weightKg: 50, reps: 5, date: T0 },
    ])
    const srv = server()
    pushRemote(srv, [setWire(setA, w1, 5, { uid: setA, client_updated_at: T1 }, { weightKg: 110, updatedAt: T1 })])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    let prs = await rowsOf(db, 'prs')
    const prA = prs.find((pr) => pr.exerciseId === 5)!
    const prB = prs.find((pr) => pr.exerciseId === 6)!
    expect(prA).toMatchObject({ weightKg: 110, id: 1 })
    expect(prB).toMatchObject({ weightKg: 50, id: 2 })

    // Reaplicar la misma página no cambia la fila del PR afectado.
    await db.table('syncCursors').clear()
    const state = (await db.table('syncState').get('state')) as Record<string, unknown>
    await db.table('syncState').put({ ...state, pullTraversal: {} } as never)
    await pullTo(srv, { db }).pull()
    prs = await rowsOf(db, 'prs')
    expect(prs.find((pr) => pr.exerciseId === 5)).toEqual(prA)
    expect(prs.find((pr) => pr.exerciseId === 6)).toEqual(prB)
  })
})
