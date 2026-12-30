// Propósito: Validación de filas de la bajada (S8/S9 avisos): una fila por día cuya clave y fecha no coinciden se aparta sin bloquear la tabla, tipos inválidos no se guardan, el reintento se recupera cuando llega una versión buena y los índices únicos no rompen la página.
// Cubre: F150 U5 T4b (S8, S9 avisos, diseño §3.5, §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullValidation.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import {
  T0,
  T1,
  cursorOf,
  nextUid,
  openAccount,
  pullTo,
  rawPullRow,
  retryRows,
  rowsOf,
  server,
} from '../../../helpers/sincronizacion/pullFixtures'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('D4 · fila por día con clave y fecha distintas', () => {
  it('se aparta solo esa fila y la buena de al lado se aplica; luego la versión buena la recupera', async () => {
    const db = await openAccount()
    const srv = server()
    let phase = 1
    const transport = {
      async pull(_cursors: Record<string, number>, options: { limit: number }) {
        if (phase === 1) {
          phase = 2
          return [
            rawPullRow({
              table_name: 'bodyWeight',
              record_key: '2026-12-03',
              revision: 10,
              data: { localDate: '2026-12-03', weightKg: 81, createdAt: T0, updatedAt: T0 },
            }),
            rawPullRow({
              table_name: 'bodyWeight',
              record_key: '2026-12-02',
              revision: 11,
              data: { localDate: '2026-12-03', weightKg: 70, createdAt: T0, updatedAt: T0 },
            }),
          ]
        }
        if (phase === 2) {
          phase = 3
          return [
            rawPullRow({
              table_name: 'bodyWeight',
              record_key: '2026-12-02',
              revision: 12,
              data: { localDate: '2026-12-02', weightKg: 70, createdAt: T0, updatedAt: T1 },
              client_updated_at: T1,
            }),
          ]
        }
        return srv.pull(
          'a1b2c3d4-1111-4222-8333-444444444444',
          { bodyWeight: 12 },
          options.limit,
        )
      },
    }
    const first = await pullTo(srv, { db, transport }).pull()
    expect(first.status).toBe('done')
    const rows = await rowsOf(db, 'bodyWeight')
    expect(rows.map((r) => r.localDate)).toEqual(['2026-12-03'])
    expect(rows[0]).toMatchObject({ localDate: '2026-12-03', weightKg: 81 })
    const retries = await retryRows(db)
    expect(retries).toHaveLength(1)
    expect(retries[0]).toMatchObject({
      tableName: 'bodyWeight',
      recordKey: '2026-12-02',
      kind: 'blocked',
    })
    expect(await cursorOf(db, 'bodyWeight')).toBe(0)

    const second = await pullTo(srv, { db, transport }).pull()
    expect(second.status).toBe('done')
    const after = await rowsOf(db, 'bodyWeight')
    expect(after.map((r) => `${r.localDate}:${r.weightKg}`).sort()).toEqual([
      '2026-12-02:70',
      '2026-12-03:81',
    ])
    expect(await retryRows(db)).toEqual([])
    expect(await cursorOf(db, 'bodyWeight')).toBeGreaterThan(0)
  })
})

describe('validación de tipos antes de guardar', () => {
  it('una serie con weightKg "abc" y otra buena al lado: la inválida se aparta y no se guarda; la buena sí', async () => {
    const db = await openAccount()
    const srv = server()
    const workoutUid = nextUid()
    const badSetUid = nextUid()
    const goodSetUid = nextUid()
    const setRow = (uid: string, weightKg: unknown, revision: number) =>
      rawPullRow({
        table_name: 'workoutSets',
        record_key: uid,
        uid,
        revision,
        data: {
          uid,
          workoutUid,
          exerciseId: 5,
          setNumber: 1,
          weightKg,
          reps: 5,
          completed: true,
          isWarmup: false,
          createdAt: T0,
          updatedAt: T0,
        },
      })
    let phase = 1
    const transport = {
      async pull() {
        if (phase === 1) {
          phase = 2
          return [
            rawPullRow({
              table_name: 'workouts',
              record_key: workoutUid,
              uid: workoutUid,
              revision: 1,
              data: {
                uid: workoutUid,
                startedAt: T0,
                finishedAt: null,
                routineId: null,
                routineDayId: null,
                localDate: '2026-12-01',
                notes: '',
                updatedAt: T0,
              },
            }),
            setRow(goodSetUid, 80, 10),
            setRow(badSetUid, 'abc', 11),
          ]
        }
        if (phase === 2) {
          phase = 3
          return [setRow(badSetUid, 72.5, 12)]
        }
        return []
      },
    }
    const first = await pullTo(srv, { db, transport }).pull()
    expect(first.status).toBe('done')
    const sets = await rowsOf(db, 'workoutSets')
    expect(sets.map((r) => r.uid)).toEqual([goodSetUid])
    expect(sets[0].weightKg).toBe(80)
    const retries = await retryRows(db)
    expect(retries).toHaveLength(1)
    expect(retries[0]).toMatchObject({ tableName: 'workoutSets', recordKey: badSetUid, kind: 'blocked' })

    const corrected = await pullTo(srv, { db, transport }).pull()
    expect(corrected.status).toBe('done')
    const after = await rowsOf(db, 'workoutSets')
    expect(after.map((r) => `${r.uid}:${r.weightKg}`).sort()).toEqual(
      [`${badSetUid}:72.5`, `${goodSetUid}:80`].sort(),
    )
    expect(await retryRows(db)).toEqual([])
    expect(await cursorOf(db, 'workoutSets')).toBeGreaterThan(0)
  })

  it('una fila con uid que no coincide con la clave se aparta sin guardarse', async () => {
    const db = await openAccount()
    const srv = server()
    const keyUid = nextUid()
    const otherUid = nextUid()
    const transport = {
      async pull() {
        return [
          rawPullRow({
            table_name: 'benchmarkResults',
            record_key: keyUid,
            uid: keyUid,
            revision: 5,
            data: {
              uid: otherUid,
              exercise: 'sentadilla',
              weightKg: 100,
              reps: 5,
              e1rm: 120,
              testedAt: T0,
              updatedAt: T0,
            },
          }),
        ]
      },
    }
    const result = await pullTo(srv, { db, transport }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'benchmarkResults')).toEqual([])
    const retries = await retryRows(db)
    expect(retries).toHaveLength(1)
    expect(retries[0]).toMatchObject({ tableName: 'benchmarkResults', recordKey: keyUid, kind: 'blocked' })
  })

  it('una fila con campos de sobre inválidos se aparta y se recupera cuando llega la versión buena de la misma clave', async () => {
    const db = await openAccount()
    const srv = server()
    const wUid = nextUid()
    let phase = 1
    const transport = {
      async pull() {
        if (phase === 1) {
          phase = 2
          return [
            rawPullRow({
              table_name: 'workouts',
              record_key: wUid,
              uid: wUid,
              revision: 7,
              client_updated_at: 'fecha-mala',
              data: {
                uid: wUid,
                startedAt: T0,
                finishedAt: null,
                routineId: null,
                routineDayId: null,
                localDate: '2026-12-01',
                notes: 'mala',
                updatedAt: T0,
              },
            }),
          ]
        }
        if (phase === 2) {
          phase = 3
          return [
            rawPullRow({
              table_name: 'workouts',
              record_key: wUid,
              uid: wUid,
              revision: 8,
              client_updated_at: T1,
              data: {
                uid: wUid,
                startedAt: T0,
                finishedAt: null,
                routineId: null,
                routineDayId: null,
                localDate: '2026-12-01',
                notes: 'buena',
                updatedAt: T1,
              },
            }),
          ]
        }
        return []
      },
    }
    const first = await pullTo(srv, { db, transport }).pull()
    expect(first.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await retryRows(db)).toHaveLength(1)
    const second = await pullTo(srv, { db, transport }).pull()
    expect(second.status).toBe('done')
    const rows = await rowsOf(db, 'workouts')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ uid: wUid, notes: 'buena' })
    expect(await retryRows(db)).toEqual([])
  })
})
