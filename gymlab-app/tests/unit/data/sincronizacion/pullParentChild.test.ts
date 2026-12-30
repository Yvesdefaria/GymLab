// Propósito: Reglas padre→hijo de la bajada (S9 D1/D2, L7–L8): cascadas que recuerdan hijos, correcciones posteriores al borrado que recuperan padre e hijos, hijos borrados por separado que siguen borrados, edición pendiente o ya enviada que sobrevive y borrado posterior que vuelve a ganar.
// Cubre: F150 U5 T4b (S2, S8, S9, L7–L8, diseño §3.4, §3.5, §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullParentChild.test.ts
import 'fake-indexeddb/auto'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import type { DexieOptions } from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import { dbNameFor } from '@/domain/accountDb'
import type { SyncPushTransport } from '@/domain/sync'
import type { SyncPullTransport } from '@/domain/syncPull'
import {
  ACCOUNT_A,
  SESSION_A,
  T0,
  T1,
  T2,
  T3,
  T4,
  makeWire,
  nextUid,
  openAccount,
  outboxRows,
  pullTo,
  pushRemote,
  rowsOf,
  server,
  setWire,
  tombstoneRows,
  workoutWire,
} from '../../../helpers/sincronizacion/pullFixtures'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

const setSystemTime = (iso: string) => {
  // Los hooks de Dexie sellan updatedAt/deletedAt con Date.now(): se fija el reloj real.
  const RealDate = Date
  const fixed = RealDate.parse(iso)
  class FakeDate extends RealDate {
    constructor(value?: string | number | Date) {
      if (value === undefined) super(fixed)
      else super(value)
    }
    static override now() {
      return fixed
    }
  }
  ;(globalThis as { Date: typeof Date }).Date = FakeDate as unknown as typeof Date
}

const restoreSystemTime = () => {
  ;(globalThis as { Date: typeof Date }).Date = Date
}

const findTomb = async (db: GymLabDB, table: string, key: string) =>
  (await tombstoneRows(db)).find((s) => s.tableName === table && s.recordKey === key)

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  restoreSystemTime()
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('D1 · un hijo que cae o se ignora por su padre vuelve cuando el padre vuelve', () => {
  it('(a) W y S ya descargados; tombstone de W en una página y edición posterior de W en una página de 500 dejan S presente', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    const sUid = nextUid()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T0 }, { notes: 'v1', updatedAt: T0 }),
      setWire(sUid, wUid, 5, { uid: sUid, client_updated_at: T1 }, { updatedAt: T1 }),
    ])
    expect((await pullTo(srv, { db, pageSize: 500 }).pull()).status).toBe('done')
    expect(await rowsOf(db, 'workoutSets')).toHaveLength(1)

    pushRemote(srv, [
      workoutWire(wUid, {
        uid: wUid,
        client_updated_at: T2,
        deleted: true,
        deleted_at: T2,
        data: {},
      }),
    ])
    expect((await pullTo(srv, { db, pageSize: 500 }).pull()).status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await rowsOf(db, 'workoutSets')).toEqual([])

    pushRemote(srv, [workoutWire(wUid, { uid: wUid, client_updated_at: T3 }, { notes: 'v2', updatedAt: T3 })])
    const result = await pullTo(srv, { db, pageSize: 500 }).pull()
    expect(result.status).toBe('done')
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({ uid: wUid, notes: 'v2' })
    const sets = await rowsOf(db, 'workoutSets')
    expect(sets).toHaveLength(1)
    expect(sets[0]).toMatchObject({ uid: sUid })
  })

  it('(a2) W@1, S@2, tombstone W@3 y edición W@4 en la misma página de 500 dejan S presente', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    const sUid = nextUid()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T0 }, { notes: 'v1', updatedAt: T0 }),
      setWire(sUid, wUid, 5, { uid: sUid, client_updated_at: T1 }, { updatedAt: T1 }),
      workoutWire(wUid, {
        uid: wUid,
        client_updated_at: T2,
        deleted: true,
        deleted_at: T2,
        data: {},
      }),
      workoutWire(wUid, { uid: wUid, client_updated_at: T3 }, { notes: 'v2', updatedAt: T3 }),
    ])
    const result = await pullTo(srv, { db, pageSize: 500 }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect(await rowsOf(db, 'workoutSets')).toHaveLength(1)
  })

  it('(b) W@1, tombstone W@2, S@3 y edición W@4 con página de 1 dejan S presente', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    const sUid = nextUid()
    pushRemote(srv, [workoutWire(wUid, { uid: wUid, client_updated_at: T0 }, { notes: 'v1', updatedAt: T0 })])
    await pullTo(srv, { db, pageSize: 1 }).pull()
    pushRemote(srv, [
      workoutWire(wUid, {
        uid: wUid,
        client_updated_at: T1,
        deleted: true,
        deleted_at: T1,
        data: {},
      }),
    ])
    await pullTo(srv, { db, pageSize: 1 }).pull()
    expect(await rowsOf(db, 'workouts')).toEqual([])
    pushRemote(srv, [
      setWire(sUid, wUid, 5, { uid: sUid, client_updated_at: T0 }, { updatedAt: T0 }),
    ])
    await pullTo(srv, { db, pageSize: 1 }).pull()
    expect(await rowsOf(db, 'workoutSets')).toEqual([])
    pushRemote(srv, [workoutWire(wUid, { uid: wUid, client_updated_at: T3 }, { notes: 'v2', updatedAt: T3 })])

    const result = await pullTo(srv, { db, pageSize: 1 }).pull()
    expect(result.status).toBe('done')
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({ uid: wUid, notes: 'v2' })
    const sets = await rowsOf(db, 'workoutSets')
    expect(sets).toHaveLength(1)
    expect(sets[0]).toMatchObject({ uid: sUid })
  })

  it('(c) reloj del teléfono 3 minutos atrás: borra W+S, el push de W sale stale y el pull restaura W y su serie', async () => {
    const options = { indexedDB: new IDBFactory(), IDBKeyRange } as unknown as DexieOptions
    const db = createDb(dbNameFor(ACCOUNT_A), options)
    applyMigrations(db)
    installSyncHooks(db)
    await db.open()
    const serverNow = new Date('2026-12-30T12:00:00.000Z')
    const srv = server(() => serverNow)
    const wUid = nextUid()
    const sUid = nextUid()
    const remoteAt = '2026-12-30T11:55:00.000Z'
    const newerAt = '2026-12-30T11:59:00.000Z'
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: remoteAt }, { notes: 'remoto', updatedAt: remoteAt }),
      setWire(sUid, wUid, 5, { uid: sUid, client_updated_at: remoteAt }, { updatedAt: remoteAt }),
    ])
    const pullTransport: SyncPullTransport = {
      async pull(cursors, opts) {
        return srv.pull(ACCOUNT_A, cursors, opts.limit)
      },
    }
    const pushTransport: SyncPushTransport = {
      async push(rows, opts) {
        return srv.push(opts.userId, rows)
      },
    }
    const behindClock = { ms: Date.parse('2026-12-30T11:57:00.000Z') }
    const deps = {
      db,
      getSession: async () => SESSION_A,
      isSessionValid: () => true,
      isActiveWorkout: () => false,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      accountsEnabled: () => true,
      now: () => new Date(behindClock.ms),
      ownerId: 'behind',
    }
    await createPullEngine({ ...deps, transport: pullTransport }).pull()
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect(await rowsOf(db, 'workoutSets')).toHaveLength(1)

    // Otro teléfono edita W después (11:59), más nuevo que el borrado local (11:57).
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: newerAt }, { notes: 'editado', updatedAt: newerAt }),
    ])

    // Borra la sesión completa con el reloj 3 minutos atrás.
    setSystemTime('2026-12-30T11:57:00.000Z')
    await db.transaction('rw', ['workoutSets', 'sessionJournals', 'workouts'], async () => {
      await db.table('workoutSets').where('workoutId').equals(1).delete()
      await db.table('workouts').delete(1)
    })
    const pushResult = await createPushEngine({ ...deps, transport: pushTransport }).push()
    expect(pushResult.status).toBe('done')
    const outbox = await outboxRows(db)
    const wEntry = outbox.find((e) => e.tableName === 'workouts')
    const sEntry = outbox.find((e) => e.tableName === 'workoutSets')
    expect(wEntry).toMatchObject({ status: 'sent' })
    // S10: el borrado derivado del hijo no se encola ni sube.
    expect(sEntry).toBeUndefined()
    // El borrado de W perdió contra la edición remota.
    expect(await srv.record(ACCOUNT_A, 'workouts', wUid)).toMatchObject({ deleted: false, data: { notes: 'editado' } })

    const pullResult = await createPullEngine({ ...deps, transport: pullTransport }).pull()
    expect(pullResult.status).toBe('done')
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({ uid: wUid, notes: 'editado' })
    const sets = await rowsOf(db, 'workoutSets')
    expect(sets).toHaveLength(1)
    expect(sets[0]).toMatchObject({ uid: sUid })
  })
})

describe('D2 · editar o añadir un hijo después del borrado del padre recupera el padre', () => {
  it('un cambio pendiente de S más nuevo que un tombstone remoto más viejo de W sobrevive y revive W', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    const sUid = nextUid()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T0 }, { notes: 'original', updatedAt: T0 }),
      setWire(sUid, wUid, 5, { uid: sUid, client_updated_at: T0 }, { updatedAt: T0 }),
    ])
    await pullTo(srv, { db }).pull()
    // Edición local de la serie en T3 (más nueva que el tombstone T2).
    await db.table('workoutSets').update(1, { weightKg: 95 } as never)
    const sOutbox = (await outboxRows(db)).find((e) => e.recordKey === sUid)!
    await db.table('syncOutbox').put({ ...sOutbox, clientUpdatedAt: T3 })
    const setRow = (await rowsOf(db, 'workoutSets'))[0]
    await db.table('workoutSets').put({ ...setRow, updatedAt: T3 } as never)
    // Llega un tombstone remoto de W en T2 (más viejo que la edición de S).
    pushRemote(srv, [
      workoutWire(wUid, {
        uid: wUid,
        client_updated_at: T2,
        deleted: true,
        deleted_at: T2,
        data: {},
      }),
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    const sets = await rowsOf(db, 'workoutSets')
    expect(sets).toHaveLength(1)
    expect(sets[0]).toMatchObject({ uid: sUid, weightKg: 95 })
    const outbox = await outboxRows(db)
    expect(outbox.find((e) => e.tableName === 'workoutSets')?.status).toBe('pending')
    expect(outbox.find((e) => e.tableName === 'workouts')).toMatchObject({
      op: 'upsert',
      status: 'pending',
    })
  })

  it('un cambio de S ya enviado (outbox sent) más nuevo que el tombstone remoto de W sobrevive y revive W', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    const sUid = nextUid()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T0 }, { notes: 'original', updatedAt: T0 }),
      setWire(sUid, wUid, 5, { uid: sUid, client_updated_at: T0 }, { updatedAt: T0 }),
    ])
    await pullTo(srv, { db }).pull()
    await db.table('workoutSets').update(1, { weightKg: 97 } as never)
    const sOutbox = (await outboxRows(db)).find((e) => e.recordKey === sUid)!
    await db.table('syncOutbox').put({ ...sOutbox, clientUpdatedAt: T3, status: 'sent' })
    const setRow = (await rowsOf(db, 'workoutSets'))[0]
    await db.table('workoutSets').put({ ...setRow, updatedAt: T3 } as never)
    // El envío de S ya llegó al servidor (revisión nueva) y luego llega el tombstone viejo de W.
    pushRemote(srv, [
      workoutWire(wUid, {
        uid: wUid,
        client_updated_at: T2,
        deleted: true,
        deleted_at: T2,
        data: {},
      }),
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect((await rowsOf(db, 'workoutSets'))[0]).toMatchObject({ uid: sUid, weightKg: 97 })
    expect((await outboxRows(db)).find((e) => e.tableName === 'workouts')).toMatchObject({
      op: 'upsert',
      status: 'pending',
    })
  })

  it('un hijo borrado por separado antes sigue borrado cuando el padre revive con una corrección', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    const s1Uid = nextUid()
    const s2Uid = nextUid()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T0 }, { notes: 'original', updatedAt: T0 }),
      setWire(s1Uid, wUid, 5, { uid: s1Uid, client_updated_at: T0 }, { updatedAt: T0 }),
      setWire(s2Uid, wUid, 7, { uid: s2Uid, client_updated_at: T0 }, { updatedAt: T0 }),
    ])
    await pullTo(srv, { db }).pull()
    // Usuario borra S1 por separado en T1 (antes del borrado del padre en T2).
    setSystemTime(T1)
    await db.table('workoutSets').delete(1)
    const s1Tomb = await findTomb(db, 'workoutSets', s1Uid)
    expect(s1Tomb).toBeDefined()
    // Otro teléfono corrige S2 en T3 después del borrado del padre.
    pushRemote(srv, [
      workoutWire(wUid, {
        uid: wUid,
        client_updated_at: T2,
        deleted: true,
        deleted_at: T2,
        data: {},
      }),
      setWire(s2Uid, wUid, 7, { uid: s2Uid, client_updated_at: T3 }, { weightKg: 102, updatedAt: T3 }),
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    const sets = await rowsOf(db, 'workoutSets')
    expect(sets.map((r) => r.uid)).toEqual([s2Uid])
    expect(sets[0]).toMatchObject({ weightKg: 102 })
  })

  it('rutina → días → ejercicios: editar un ejercicio después del borrado revive rutina, día y ejercicios, y no los borrados por separado', async () => {
    const db = await openAccount()
    await db.table('exercises').bulkPut([
      { id: 5, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
      { id: 7, slug: 'sentadilla', name: 'Sentadilla', muscleGroup: 'piernas', equipment: ['barra'], instructions: '' },
    ] as never[])
    const srv = server()
    const rUid = nextUid()
    const dUid = nextUid()
    const i1Uid = nextUid()
    const i2Uid = nextUid()
    pushRemote(srv, [
      makeWire('routines', rUid, { uid: rUid, slug: 'mia', title: 'Mía', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: true, createdAt: T0, updatedAt: T0 }, { uid: rUid }),
      makeWire('routineDays', dUid, { uid: dUid, routineUid: rUid, dayIndex: 0, name: 'Día A', updatedAt: T0 }, { uid: dUid }),
      makeWire('routineItems', i1Uid, { uid: i1Uid, routineDayUid: dUid, exerciseId: 999, exerciseSlug: 'press-banca', targetSets: 3, targetReps: 8, restSec: 60, order: 0, updatedAt: T0 }, { uid: i1Uid }),
      makeWire('routineItems', i2Uid, { uid: i2Uid, routineDayUid: dUid, exerciseId: 999, exerciseSlug: 'sentadilla', targetSets: 3, targetReps: 8, restSec: 60, order: 1, updatedAt: T0 }, { uid: i2Uid }),
    ])
    await pullTo(srv, { db }).pull()
    // Borra I1 por separado antes del borrado de la rutina.
    await db.table('routineItems').delete(
      ((await rowsOf(db, 'routineItems')).find((r) => r.uid === i1Uid) as Record<string, unknown>).id as never,
    )
    // Tombstone de rutina en T2 y corrección de I2 en T3.
    pushRemote(srv, [
      makeWire('routines', rUid, {}, { uid: rUid, deleted: true, deleted_at: T2, client_updated_at: T2, data: {} }),
      makeWire('routineItems', i2Uid, { uid: i2Uid, routineDayUid: dUid, exerciseId: 999, exerciseSlug: 'sentadilla', targetSets: 4, targetReps: 10, restSec: 90, order: 1, updatedAt: T3 }, { uid: i2Uid, client_updated_at: T3 }),
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'routines')).toHaveLength(1)
    expect(await rowsOf(db, 'routineDays')).toHaveLength(1)
    const items = await rowsOf(db, 'routineItems')
    expect(items.map((r) => r.uid)).toEqual([i2Uid])
    expect(items[0]).toMatchObject({ targetSets: 4, targetReps: 10 })
  })

  it('el diario cae en cascada con el entreno y vuelve cuando el entreno vuelve; editarlo después del borrado revive el entreno', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    const jUid = nextUid()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T0 }, { notes: 'v1', updatedAt: T0 }),
      makeWire('sessionJournals', jUid, {
        uid: jUid,
        workoutUid: wUid,
        energy: 4,
        sleep: 3,
        mood: 4,
        soreness: 2,
        createdAt: T0,
        updatedAt: T0,
      }, { uid: jUid }),
    ])
    await pullTo(srv, { db }).pull()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T2, deleted: true, deleted_at: T2, data: {} }),
    ])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'sessionJournals')).toEqual([])
    // Otra sesión vuelve en T3 (tras el borrado en T2): el diario guardado vuelve con ella.
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T3 }, { notes: 'v2', updatedAt: T3 }),
    ])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'sessionJournals')).toHaveLength(1)

    // Ahora se borra de nuevo en T4 y un diario editado en T5 revive el entreno.
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: '2026-12-04T10:00:00.000Z', deleted: true, deleted_at: '2026-12-04T10:00:00.000Z', data: {} }),
    ])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'sessionJournals')).toEqual([])
    pushRemote(srv, [
      makeWire('sessionJournals', jUid, {
        uid: jUid,
        workoutUid: wUid,
        energy: 5,
        sleep: 4,
        mood: 5,
        soreness: 1,
        createdAt: T0,
        updatedAt: '2026-12-05T10:00:00.000Z',
      }, { uid: jUid, client_updated_at: '2026-12-05T10:00:00.000Z' }),
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect((await rowsOf(db, 'sessionJournals'))[0]).toMatchObject({ uid: jUid, mood: 5 })
  })

  it('rutina: cascada recuerda días y ejercicios; una edición de rutina posterior los devuelve, menos el borrado por separado', async () => {
    const db = await openAccount()
    await db.table('exercises').bulkPut([
      { id: 5, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
      { id: 7, slug: 'sentadilla', name: 'Sentadilla', muscleGroup: 'piernas', equipment: ['barra'], instructions: '' },
    ] as never[])
    const srv = server()
    const rUid = nextUid()
    const dUid = nextUid()
    const i1Uid = nextUid()
    const i2Uid = nextUid()
    pushRemote(srv, [
      makeWire('routines', rUid, { uid: rUid, slug: 'mia3', title: 'Mía', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: true, createdAt: T0, updatedAt: T0 }, { uid: rUid }),
      makeWire('routineDays', dUid, { uid: dUid, routineUid: rUid, dayIndex: 0, name: 'Día A', updatedAt: T0 }, { uid: dUid }),
      makeWire('routineItems', i1Uid, { uid: i1Uid, routineDayUid: dUid, exerciseId: 5, targetSets: 3, targetReps: 8, restSec: 60, order: 0, updatedAt: T0 }, { uid: i1Uid }),
      makeWire('routineItems', i2Uid, { uid: i2Uid, routineDayUid: dUid, exerciseId: 7, targetSets: 3, targetReps: 8, restSec: 60, order: 1, updatedAt: T0 }, { uid: i2Uid }),
    ])
    await pullTo(srv, { db }).pull()
    await db.table('routineItems').delete(
      ((await rowsOf(db, 'routineItems')).find((r) => r.uid === i1Uid) as Record<string, unknown>).id as never,
    )
    pushRemote(srv, [
      makeWire('routines', rUid, {}, { uid: rUid, deleted: true, deleted_at: T2, client_updated_at: T2, data: {} }),
    ])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'routineDays')).toEqual([])
    expect(await rowsOf(db, 'routineItems')).toEqual([])
    expect((await tombstoneRows(db)).map((s) => s.tableName).sort()).toEqual(['routineItems', 'routines'])
    const parked = ((await db.table('syncState').toArray()) as Array<Record<string, unknown>>)
      .map((row) => row.parkedLocal as Record<string, unknown> | undefined)
      .filter(Boolean)
    expect(parked.map((item) => item!.tableName).sort()).toEqual(['routineDays', 'routineItems'])
    // La rutina vuelve editada después del borrado: vuelven día y el ejercicio que quedaba.
    pushRemote(srv, [
      makeWire('routines', rUid, { uid: rUid, slug: 'mia3', title: 'Mía editada', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: true, createdAt: T0, updatedAt: T3 }, { uid: rUid, client_updated_at: T3 }),
    ])
    await pullTo(srv, { db }).pull()
    expect((await rowsOf(db, 'routines'))[0]).toMatchObject({ title: 'Mía editada' })
    expect(await rowsOf(db, 'routineDays')).toHaveLength(1)
    expect((await rowsOf(db, 'routineItems')).map((r) => r.uid)).toEqual([i2Uid])
  })

  it('un borrado del padre posterior a la corrección vuelve a ganar y no resucita en el pull siguiente', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    const sUid = nextUid()
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T0 }, { notes: 'v1', updatedAt: T0 }),
      setWire(sUid, wUid, 5, { uid: sUid, client_updated_at: T0 }, { updatedAt: T0 }),
    ])
    await pullTo(srv, { db }).pull()
    await db.table('workoutSets').update(1, { weightKg: 90 } as never)
    const sOutbox = (await outboxRows(db)).find((e) => e.recordKey === sUid)!
    await db.table('syncOutbox').put({ ...sOutbox, clientUpdatedAt: T3 })
    await db.table('workoutSets').put({ ...(await rowsOf(db, 'workoutSets'))[0], updatedAt: T3 } as never)
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T2, deleted: true, deleted_at: T2, data: {} }),
    ])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect(await rowsOf(db, 'workoutSets')).toHaveLength(1)
    // Borrado posterior (T4 > corrección T3): vuelve a borrar padre e hijos.
    pushRemote(srv, [
      workoutWire(wUid, { uid: wUid, client_updated_at: T4, deleted: true, deleted_at: T4, data: {} }),
    ])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await rowsOf(db, 'workoutSets')).toEqual([])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await rowsOf(db, 'workoutSets')).toEqual([])
  })
})
