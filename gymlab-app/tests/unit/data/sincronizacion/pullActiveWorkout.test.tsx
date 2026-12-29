// @vitest-environment jsdom
// Propósito: Un entreno activo en el store apuntando a una rutina que se borró remotamente frena la bajada; al terminar/resetear el entreno, el tombstone remoto se aplica y deja el entreno guardado sin rutina (sin huérfanas ni tocar la sesión activa mientras corre).
// Cubre: F150 U5 (S5, S8, diseño §4.5, §8 fila U5) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullActiveWorkout.test.tsx
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createPullEngine } from '@/data/sync/pull'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => void memory.clear(),
})
const { useActiveWorkoutStore } = await import('@/store/activeWorkoutStore')
import {
  ENGINE_NOW,
  SESSION_A,
  T0,
  T1,
  makeWire,
  nextUid,
  openAccount,
  pullTo,
  pushRemote,
  rowsOf,
  seedLocal,
  server,
  transportFor,
} from '../../../helpers/sincronizacion/pullFixtures'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

const ACTIVE_KEY = 'gymLab-activeWorkout'

const flushActiveWorkout = () => {
  window.dispatchEvent(new Event('pagehide'))
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
  memory.clear()
  useActiveWorkoutStore.getState().reset()
})

afterEach(async () => {
  useActiveWorkoutStore.getState().reset()
  memory.clear()
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('entreno activo y rutina borrada remotamente', () => {
  it('con el store activo apuntando a la rutina la bajada se difiere; al resetear aplica el borrado y desprende el workout', async () => {
    const db = await openAccount()
    const routineUid = nextUid()
    const dayUid = nextUid()
    const workoutUid = nextUid()
    await seedLocal(db, 'routines', [
      { id: 10001, uid: routineUid, slug: 'mia', title: 'Mía', objective: 'fuerza', level: 'principiante', description: '', daysCount: 1, isCustom: true, updatedAt: T0 },
    ])
    await seedLocal(db, 'routineDays', [
      { id: 10002, uid: dayUid, routineId: 10001, dayIndex: 0, name: 'Día 1', updatedAt: T0 },
    ])
    await seedLocal(db, 'workouts', [
      { id: 1, uid: workoutUid, startedAt: T0, finishedAt: null, routineId: 10001, routineDayId: 10002, localDate: '2026-12-01', notes: 'guardado', updatedAt: T0 },
    ])

    useActiveWorkoutStore.setState({
      workoutId: null,
      startedAt: new Date().toISOString(),
      routineId: 10001,
      routineDayId: 10002,
      exercises: [{ exerciseId: 5, exerciseName: 'Press banca', sets: [] }],
      sessionNote: '',
    })
    flushActiveWorkout()
    expect(localStorage.getItem(ACTIVE_KEY)).toContain('startedAt')

    const srv = server()
    pushRemote(srv, [
      makeWire('routines', routineUid, {}, {
        uid: routineUid,
        deleted: true,
        deleted_at: T1,
        client_updated_at: T1,
        data: {},
      }),
    ])

    const engine = createPullEngine({
      db,
      transport: transportFor(srv),
      getSession: async () => SESSION_A,
      isSessionValid: () => true,
      isReadOnly: () => false,
      isResetInProgress: () => false,
      isRestoreInProgress: () => false,
      accountsEnabled: () => true,
      now: () => ENGINE_NOW,
      ownerId: 'active-workout-test',
    })
    const deferred = await engine.pull()
    expect(deferred.status).toBe('deferred')
    expect(deferred.reason).toBe('active_workout')
    expect(await rowsOf(db, 'routines')).toHaveLength(1)
    expect(useActiveWorkoutStore.getState().routineId).toBe(10001)
    expect(useActiveWorkoutStore.getState().startedAt).not.toBeNull()

    useActiveWorkoutStore.getState().reset()
    flushActiveWorkout()
    const applied = await pullTo(srv, { db }).pull()
    expect(applied.status).toBe('done')
    expect(await rowsOf(db, 'routines')).toEqual([])
    expect(await rowsOf(db, 'routineDays')).toEqual([])
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({
      uid: workoutUid,
      routineId: null,
      routineDayId: null,
    })
  })
})
