// Propósito: Remapeo de referencias en la bajada U5: los ids numéricos de ejercicio no se confían del cable (se resuelven por exerciseSlug), un slug desconocido conserva el id recibido y queda en reintento hasta que el catálogo lo tenga, y los snapshots se remapean por slug.
// Cubre: F150 U5 (S5, diseño §2.4, §4.4, §8 fila U5) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullRemap.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import {
  T0,
  T1,
  nextUid,
  openAccount,
  pullTo,
  pushRemote,
  retryRows,
  rowsOf,
  seedLocal,
  server,
  setWire,
  workoutWire,
} from '../../../helpers/sincronizacion/pullFixtures'

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await (await import('../../../helpers/sincronizacion/syncDb')).closeOpened()
})

describe('remapeo por slug', () => {
  it('workoutSets, rutina, snapshots y notas usan el slug y nunca el id numérico recibido', async () => {
    const db = await openAccount()
    await seedLocal(db, 'exercises', [
      { id: 77, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
    ])
    const srv = server()
    const workoutUid = nextUid()
    const setUid = nextUid()
    pushRemote(srv, [
      workoutWire(workoutUid, { uid: workoutUid }, {
        muscleSnapshot: { 999: { pecho: 1 } },
        planSnapshot: { 999: { sets: 4, reps: 6 } },
        snapshotExerciseSlugs: { 999: 'press-banca' },
      }),
      setWire(setUid, workoutUid, 999, { uid: setUid }, { exerciseSlug: 'press-banca' }),
      {
        table: 'exerciseNotes',
        record_key: 'ex:999',
        data: { exerciseId: 999, exerciseSlug: 'press-banca', note: 'nota', updatedAt: T1 },
        deleted: false,
        client_updated_at: T1,
        device: 'remoto',
        send_id: nextUid(),
      },
    ])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect((await rowsOf(db, 'workoutSets'))[0]).toMatchObject({ exerciseId: 77 })
    const workout = (await rowsOf(db, 'workouts'))[0]
    expect(workout.muscleSnapshot).toEqual({ 77: { pecho: 1 } })
    expect(workout.planSnapshot).toEqual({ 77: { sets: 4, reps: 6 } })
    expect((await rowsOf(db, 'exerciseNotes'))[0]).toMatchObject({ exerciseId: 77, note: 'nota' })
  })

  it('un exerciseSlug desconocido aplica con el id recibido, queda en reintento y se remapea cuando llega el catálogo', async () => {
    const db = await openAccount()
    const srv = server()
    const workoutUid = nextUid()
    const setUid = nextUid()
    pushRemote(srv, [
      workoutWire(workoutUid, { uid: workoutUid }),
      setWire(setUid, workoutUid, 999, { uid: setUid }, { exerciseSlug: 'ejercicio-nuevo', weightKg: 120, reps: 3 }),
    ])

    const first = await pullTo(srv, { db }).pull()
    expect(first.status).toBe('done')
    let sets = await rowsOf(db, 'workoutSets')
    expect(sets).toHaveLength(1)
    expect(sets[0]).toMatchObject({ exerciseId: 999, workoutId: (await rowsOf(db, 'workouts'))[0].id })
    let retries = await retryRows(db)
    expect(retries).toHaveLength(1)
    expect(retries[0]).toMatchObject({ tableName: 'workoutSets', kind: 'remap', reason: 'unknown_exercise' })

    await seedLocal(db, 'exercises', [
      { id: 42, slug: 'ejercicio-nuevo', name: 'Nuevo', muscleGroup: 'espalda', equipment: ['barra'], instructions: '' },
    ])
    const second = await pullTo(srv, { db }).pull()
    expect(second.status).toBe('done')
    sets = await rowsOf(db, 'workoutSets')
    expect(sets).toHaveLength(1)
    expect(sets[0].exerciseId).toBe(42)
    expect(await retryRows(db)).toEqual([])
    const prs = await rowsOf(db, 'prs')
    expect(prs.some((pr) => pr.exerciseId === 42 && pr.weightKg === 120 && pr.reps === 3)).toBe(true)
    expect(prs.some((pr) => pr.exerciseId === 999)).toBe(false)
  })

  it('activeProgram propio se remapea por routineUid sin confiar en numericidad', async () => {
    const db = await openAccount()
    const srv = server()
    const routineUid = nextUid()
    pushRemote(srv, [
      {
        table: 'routines',
        record_key: routineUid,
        uid: routineUid,
        data: {
          uid: routineUid,
          slug: 'propia',
          title: 'Propia',
          objective: 'fuerza',
          level: 'principiante',
          description: '',
          daysCount: 1,
          isCustom: true,
          createdAt: T0,
          updatedAt: T0,
        },
        deleted: false,
        client_updated_at: T0,
        device: 'remoto',
        send_id: nextUid(),
      },
      {
        table: 'activeProgram',
        record_key: '1',
        data: {
          routineUid,
          routineId: 9999,
          startDate: '2026-12-01',
          weekdays: [1, 2],
          createdAt: T0,
          updatedAt: T0,
        },
        deleted: false,
        client_updated_at: T0,
        device: 'remoto',
        send_id: nextUid(),
      },
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    const routine = (await rowsOf(db, 'routines'))[0]
    const program = (await db.table('activeProgram').get(1)) as Record<string, unknown>
    expect(program.routineId).toBe(routine.id)
    expect(routine.id).toBeGreaterThanOrEqual(10000)
    expect(program.routineId).not.toBe(9999)
  })
})
