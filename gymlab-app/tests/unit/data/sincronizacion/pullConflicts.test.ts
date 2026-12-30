// Propósito: Conflictos de la bajada U5 contra la outbox viva: local más nuevo conserva, local más viejo queda superseded, empates gana borrado/remoto, remoto revive borrado local, per-day gana el más reciente, singletons/claves naturales/claims, tombstones y padre borrado con hijos locales más nuevos; recreación.
// Cubre: F150 U5 (S5, diseño §4.4, §8 fila U5 y S8) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullConflicts.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import {
  T0,
  T1,
  T2,
  T3,
  cursorOf,
  makeWire,
  nextUid,
  openAccount,
  outboxRows,
  pullTo,
  pushRemote,
  rowsOf,
  seedLocal,
  server,
  tombstoneRows,
  weightWire,
  workoutWire,
} from '../../../helpers/sincronizacion/pullFixtures'

const setOutboxTime = async (
  db: Awaited<ReturnType<typeof openAccount>>,
  tableName: string,
  recordKey: string,
  timestamp: string,
) => {
  const entry = (await db
    .table('syncOutbox')
    .where('[tableName+recordKey]')
    .equals([tableName, recordKey])
    .first()) as Record<string, unknown> | undefined
  expect(entry).toBeDefined()
  await db.table('syncOutbox').put({
    ...entry,
    clientUpdatedAt: timestamp,
    ...(entry?.op === 'delete' ? { deletedAt: timestamp } : {}),
  })
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await (await import('../../../helpers/sincronizacion/syncDb')).closeOpened()
})

describe('conflictos con la outbox viva', () => {
  it('un cambio local pendiente más nuevo se conserva y el cursor avanza', async () => {
    const db = await openAccount()
    const uid = nextUid()
    await db.table('workouts').add({
      id: 1,
      uid,
      startedAt: T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'local-nuevo',
    } as never)
    const srv = server()
    pushRemote(srv, [
      workoutWire(uid, { uid, client_updated_at: T0 }, { notes: 'remoto-viejo', updatedAt: T0 }),
    ])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(result.kept).toBe(1)
    const [workout] = await rowsOf(db, 'workouts')
    expect(workout.notes).toBe('local-nuevo')
    const outbox = await outboxRows(db)
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({ tableName: 'workouts', recordKey: uid, status: 'pending' })
    expect(await cursorOf(db, 'workouts')).toBeGreaterThan(0)
  })

  it('un pendiente local más viejo pierde con el remoto y queda superseded', async () => {
    const db = await openAccount()
    const uid = nextUid()
    await db.table('workouts').add({
      id: 1,
      uid,
      startedAt: T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'local-viejo',
    } as never)
    await setOutboxTime(db, 'workouts', uid, T0)
    const srv = server()
    pushRemote(srv, [
      workoutWire(uid, { uid, client_updated_at: T1 }, { notes: 'remoto-nuevo', updatedAt: T1 }),
    ])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect((await rowsOf(db, 'workouts'))[0].notes).toBe('remoto-nuevo')
    const [entry] = await outboxRows(db)
    expect(entry).toMatchObject({ recordKey: uid, status: 'superseded' })
  })

  it('empate entre ediciones gana el remoto; empate edición/borrado gana el borrado', async () => {
    const db = await openAccount()
    const editUid = nextUid()
    const delUid = nextUid()
    await db.table('workouts').bulkAdd([
      {
        id: 1,
        uid: editUid,
        startedAt: T0,
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2026-12-01',
        notes: 'local',
      },
      {
        id: 2,
        uid: delUid,
        startedAt: T0,
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2026-12-02',
        notes: 'local-edit',
      },
    ] as never[])
    await setOutboxTime(db, 'workouts', editUid, T1)
    await setOutboxTime(db, 'workouts', delUid, T1)
    const srv = server()
    pushRemote(srv, [
      workoutWire(editUid, { uid: editUid, client_updated_at: T1 }, { notes: 'remoto', updatedAt: T1 }),
      workoutWire(delUid, {
        uid: delUid,
        client_updated_at: T1,
        deleted: true,
        deleted_at: T1,
        data: {},
      }),
    ])

    await pullTo(srv, { db }).pull()
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({ uid: editUid, notes: 'remoto' })
    const entries = await outboxRows(db)
    expect(entries.find((e) => e.recordKey === editUid)?.status).toBe('superseded')
    expect(entries.find((e) => e.recordKey === delUid)?.status).toBe('superseded')
    expect((await tombstoneRows(db)).some((s) => s.recordKey === delUid)).toBe(true)
  })

  it('empate entre borrado local y edición remota conserva el borrado local', async () => {
    const db = await openAccount()
    const uid = nextUid()
    await db.table('workouts').add({
      id: 1,
      uid,
      startedAt: T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'local',
    } as never)
    await db.table('workouts').delete(1)
    await setOutboxTime(db, 'workouts', uid, T1)
    const srv = server()
    pushRemote(srv, [
      workoutWire(uid, { uid, client_updated_at: T1 }, { notes: 'remoto', updatedAt: T1 }),
    ])

    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'workouts')).toEqual([])
    const [entry] = await outboxRows(db)
    expect(entry).toMatchObject({ recordKey: uid, op: 'delete', status: 'pending' })
  })

  it('un remoto más nuevo revive una fila borrada localmente y limpia el tombstone', async () => {
    const db = await openAccount()
    const uid = nextUid()
    await db.table('workouts').add({
      id: 1,
      uid,
      startedAt: T0,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'local',
    } as never)
    await db.table('workouts').delete(1)
    await setOutboxTime(db, 'workouts', uid, T1)
    expect(await tombstoneRows(db)).toHaveLength(1)
    const srv = server()
    pushRemote(srv, [
      workoutWire(uid, { uid, client_updated_at: T2 }, { notes: 'resucitado', updatedAt: T2 }),
    ])

    await pullTo(srv, { db }).pull()
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0].notes).toBe('resucitado')
    expect((await outboxRows(db))[0].status).toBe('superseded')
    expect(await tombstoneRows(db)).toEqual([])
  })

  it('per-day: gana el día más reciente y conserva el id local al reemplazar', async () => {
    const db = await openAccount()
    await db.table('bodyWeight').add({
      id: 4,
      uid: nextUid(),
      localDate: '2026-12-01',
      weightKg: 80,
      createdAt: T0,
      updatedAt: T0,
    } as never)
    await setOutboxTime(db, 'bodyWeight', '2026-12-01', T0)
    const srv = server()
    pushRemote(srv, [weightWire('2026-12-01', 81, { client_updated_at: T1 }, { updatedAt: T1 })])

    await pullTo(srv, { db }).pull()
    const weights = await rowsOf(db, 'bodyWeight')
    expect(weights).toHaveLength(1)
    expect(weights[0]).toMatchObject({ id: 4, localDate: '2026-12-01', weightKg: 81 })
    expect((await outboxRows(db))[0].status).toBe('superseded')
  })

  it('singletons y claimKey: profile conserva id/uid/userId, claimKey actualiza sin duplicar y uid único no falla', async () => {
    const db = await openAccount()
    const localProfileUid = nextUid()
    const localUserId = nextUid()
    const claimUid = nextUid()
    const clashUid = nextUid()
    await seedLocal(db, 'profile', [
      {
        id: 1,
        displayName: 'Viejo',
        weeklyGoal: 3,
        createdAt: T0,
        uid: localProfileUid,
        userId: localUserId,
        updatedAt: T0,
      },
    ])
    await seedLocal(db, 'achievementClaims', [
      {
        id: 5,
        uid: claimUid,
        achievementId: 'primer-paso',
        claimKey: 'primer-paso:once',
        cycleKey: 'once',
        earnedLocalDate: '2026-12-01',
        criteriaVersion: 'v1',
        createdAt: T0,
        updatedAt: T0,
      },
      {
        id: 6,
        uid: clashUid,
        achievementId: 'racha-4',
        claimKey: 'racha-4:once',
        cycleKey: 'once',
        earnedLocalDate: '2026-12-01',
        criteriaVersion: 'v1',
        createdAt: T0,
        updatedAt: T0,
      },
    ])
    const srv = server()
    const newClaimKey = 'racha-8:once'
    pushRemote(srv, [
      makeWire('profile', '1', { displayName: 'Nuevo', weeklyGoal: 5, createdAt: T0, updatedAt: T1 }),
      makeWire('achievementClaims', 'primer-paso:once', {
        uid: nextUid(),
        achievementId: 'primer-paso',
        claimKey: 'primer-paso:once',
        cycleKey: 'once',
        earnedLocalDate: '2026-12-02',
        criteriaVersion: 'v2',
        createdAt: T0,
        updatedAt: T1,
      }),
      makeWire('achievementClaims', newClaimKey, {
        uid: clashUid,
        achievementId: 'racha-8',
        claimKey: newClaimKey,
        cycleKey: 'once',
        earnedLocalDate: '2026-12-02',
        criteriaVersion: 'v2',
        createdAt: T0,
        updatedAt: T1,
      }),
    ])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    const profile = (await db.table('profile').get(1)) as Record<string, unknown>
    expect(profile).toMatchObject({
      id: 1,
      uid: localProfileUid,
      userId: localUserId,
      displayName: 'Nuevo',
      weeklyGoal: 5,
    })
    const claims = await rowsOf(db, 'achievementClaims')
    expect(claims).toHaveLength(3)
    const updated = claims.find((c) => c.claimKey === 'primer-paso:once')!
    expect(updated).toMatchObject({ id: 5, uid: claimUid, criteriaVersion: 'v2' })
    const added = claims.find((c) => c.claimKey === newClaimKey)!
    expect(added.uid).not.toBe(clashUid)
    expect(claims.find((c) => c.uid === clashUid)?.claimKey).toBe('racha-4:once')
  })

  it('borrar y recrear en remoto: el tombstone borra y un upsert posterior revive con el mismo id lógico', async () => {
    const db = await openAccount()
    const uid = nextUid()
    const srv = server()
    pushRemote(srv, [workoutWire(uid, { uid, client_updated_at: T0 }, { notes: 'v1', updatedAt: T0 })])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    pushRemote(srv, [
      workoutWire(uid, {
        uid,
        client_updated_at: T1,
        deleted: true,
        deleted_at: T1,
        data: {},
      }),
    ])
    await pullTo(srv, { db }).pull()
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await tombstoneRows(db)).toHaveLength(1)
    pushRemote(srv, [workoutWire(uid, { uid, client_updated_at: T2 }, { notes: 'v2', updatedAt: T2 })])
    await pullTo(srv, { db }).pull()
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({ uid, notes: 'v2' })
    expect(await tombstoneRows(db)).toEqual([])
  })

  it('borrado remoto de una rutina más nuevo que sus hijos: cascada sin huérfanas y outbox superseded', async () => {
    const db = await openAccount()
    const routineUid = nextUid()
    const dayUid = nextUid()
    const itemUid = nextUid()
    const workoutUid = nextUid()
    await seedLocal(db, 'routines', [
      { id: 10001, uid: routineUid, slug: 'mia', title: 'Mía', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: true, updatedAt: T0 },
    ])
    await seedLocal(db, 'routineDays', [
      { id: 10002, uid: dayUid, routineId: 10001, dayIndex: 0, name: 'Día', updatedAt: T1 },
    ])
    await seedLocal(db, 'routineItems', [
      { id: 10003, uid: itemUid, routineDayId: 10002, exerciseId: 5, targetSets: 3, targetReps: 8, restSec: 60, order: 0, updatedAt: T1 },
    ])
    await seedLocal(db, 'workouts', [
      { id: 7, uid: workoutUid, startedAt: T0, finishedAt: null, routineId: 10001, routineDayId: 10002, localDate: '2026-12-01', notes: 'hecho', updatedAt: T0 },
    ])
    await seedLocal(db, 'activeProgram', [
      { id: 1, routineId: 10001, startDate: '2026-12-01', weekdays: [1], createdAt: T0, updatedAt: T0 },
    ])
    // Hijos con cambios locales pendientes más nuevos que el borrado remoto.
    await db.table('syncOutbox').bulkPut([
      {
        tableName: 'routineDays',
        recordKey: dayUid,
        uid: dayUid,
        op: 'upsert',
        clientUpdatedAt: T1,
        status: 'pending',
        attempts: 0,
        createdAt: T1,
      },
      {
        tableName: 'routineItems',
        recordKey: itemUid,
        uid: itemUid,
        op: 'upsert',
        clientUpdatedAt: T1,
        status: 'pending',
        attempts: 0,
        createdAt: T1,
      },
    ] as never[])
    const srv = server()
    pushRemote(srv, [
      makeWire('routines', routineUid, {}, {
        uid: routineUid,
        deleted: true,
        deleted_at: T2,
        client_updated_at: T2,
        data: {},
      }),
    ])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'routines')).toEqual([])
    expect(await rowsOf(db, 'routineDays')).toEqual([])
    expect(await rowsOf(db, 'routineItems')).toEqual([])
    expect(await rowsOf(db, 'activeProgram')).toEqual([])
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({
      uid: workoutUid,
      routineId: null,
      routineDayId: null,
      routineLinkUid: routineUid,
    })
    const tomb = await tombstoneRows(db)
    expect(tomb.map((s) => `${s.tableName}:${s.recordKey}`).sort()).toEqual([`routines:${routineUid}`])
    const parked = ((await db.table('syncState').toArray()) as Array<Record<string, unknown>>)
      .map((row) => row.parkedLocal as Record<string, unknown> | undefined)
      .filter(Boolean)
    expect(parked.map((item) => `${String(item!.tableName)}:${String(item!.recordKey)}`).sort()).toEqual(
      [
        `activeProgram:1`,
        `routineDays:${dayUid}`,
        `routineItems:${itemUid}`,
      ].sort(),
    )
    const outbox = await outboxRows(db)
    expect(outbox.find((entry) => entry.tableName === 'routines')).toBeUndefined()
    expect(outbox.filter((entry) => entry.tableName !== 'routines').every((entry) => entry.status === 'pending')).toBe(true)
  })
  it('editar un hijo de rutina después del borrado de la rutina revive la rutina, el día y el ejercicio (S9 D2/L8)', async () => {
    const db = await openAccount()
    const routineUid = nextUid()
    const dayUid = nextUid()
    const itemUid = nextUid()
    await seedLocal(db, 'routines', [
      { id: 10001, uid: routineUid, slug: 'mia2', title: 'Mía', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: true, updatedAt: T0 },
    ])
    await seedLocal(db, 'routineDays', [
      { id: 10002, uid: dayUid, routineId: 10001, dayIndex: 0, name: 'Día', updatedAt: T3 },
    ])
    await seedLocal(db, 'routineItems', [
      { id: 10003, uid: itemUid, routineDayId: 10002, exerciseId: 5, targetSets: 4, targetReps: 10, restSec: 60, order: 0, updatedAt: T3 },
    ])
    await db.table('syncOutbox').bulkPut([
      { tableName: 'routineItems', recordKey: itemUid, uid: itemUid, op: 'upsert', clientUpdatedAt: T3, status: 'pending', attempts: 0, createdAt: T3 },
    ] as never[])
    const srv = server()
    pushRemote(srv, [
      makeWire('routines', routineUid, {}, {
        uid: routineUid,
        deleted: true,
        deleted_at: T2,
        client_updated_at: T2,
        data: {},
      }),
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'routines')).toHaveLength(1)
    expect(await rowsOf(db, 'routineDays')).toHaveLength(1)
    expect((await rowsOf(db, 'routineItems'))[0]).toMatchObject({ uid: itemUid, targetSets: 4 })
    const outbox = await outboxRows(db)
    expect(outbox.find((entry) => entry.tableName === 'routines')).toMatchObject({ op: 'upsert', status: 'pending' })
  })
})
