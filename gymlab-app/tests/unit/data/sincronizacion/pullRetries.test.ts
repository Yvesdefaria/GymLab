// Propósito: Cursores, reintentos y robustez de la bajada U5: padre ausente no bloquea el resto ni avanza el cursor, hijo que llega antes que su padre entre páginas/tablas se aplica al llegar el padre, fila envenenada no rompe la página, tabla desconocida queda en reintento, slug de catálogo desconocido se adjunta al actualizar el catálogo y los índices únicos locales no revientan la página.
// Cubre: F150 U5 (S5, diseño §4.4, §8 fila U5 y S8) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullRetries.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import {
  T0,
  T1,
  cursorOf,
  makeWire,
  nextUid,
  openAccount,
  pullTo,
  pushRemote,
  rawPullRow,
  retryRows,
  rowsOf,
  seedLocal,
  server,
  setWire,
  weightWire,
  workoutWire,
} from '../../../helpers/sincronizacion/pullFixtures'

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await (await import('../../../helpers/sincronizacion/syncDb')).closeOpened()
})

describe('padre ausente y orden entre páginas', () => {
  it('hijo antes que padre entre páginas y tablas: no bloquea el resto, no avanza su cursor y se aplica al llegar el padre', async () => {
    const db = await openAccount()
    const srv = server()
    const workoutUid = nextUid()
    const setUid = nextUid()
    // Revisiones: hijo (1), otro (2), padre (3)
    pushRemote(srv, [setWire(setUid, workoutUid, 5)])
    pushRemote(srv, [weightWire('2026-12-01', 80)])
    pushRemote(srv, [workoutWire(workoutUid, { uid: workoutUid }, { updatedAt: T1 })])

    const first = await pullTo(srv, { db, pageSize: 1, maxPages: 1 }).pull()
    expect(first.status).toBe('done')
    expect(first.pages).toBe(1)
    expect(await rowsOf(db, 'workoutSets')).toEqual([])
    expect(await rowsOf(db, 'bodyWeight')).toEqual([])
    expect(await cursorOf(db, 'workoutSets')).toBe(0)
    let retries = await retryRows(db)
    expect(retries).toHaveLength(1)
    expect(retries[0]).toMatchObject({ tableName: 'workoutSets', reason: 'missing_parent', kind: 'blocked' })

    const second = await pullTo(srv, { db, pageSize: 1, maxPages: 1 }).pull()
    expect(second.status).toBe('done')
    expect(await rowsOf(db, 'bodyWeight')).toHaveLength(1)
    expect(await rowsOf(db, 'workouts')).toEqual([])
    // El hijo sigue sin poder aplicarse (no está su padre todavía) y su cursor sigue sin avanzar.
    expect(await cursorOf(db, 'workoutSets')).toBe(0)
    expect(await cursorOf(db, 'bodyWeight')).toBeGreaterThan(0)
    retries = await retryRows(db)
    expect(retries.map((r) => r.tableName)).toEqual(['workoutSets'])

    const third = await pullTo(srv, { db, pageSize: 1 }).pull()
    expect(third.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect(await rowsOf(db, 'workoutSets')).toHaveLength(1)
    expect(await retryRows(db)).toEqual([])
    expect(await cursorOf(db, 'workoutSets')).toBeGreaterThan(0)
  })
})

describe('filas dañadas o desconocidas', () => {
  it('una fila envenenada no detiene el resto, queda en reintento y su cursor de tabla no avanza', async () => {
    const db = await openAccount()
    const srv = server()
    const workoutUid = nextUid()
    pushRemote(srv, [weightWire('2026-12-01', 80), workoutWire(workoutUid, { uid: workoutUid })])
    const poisonRevision = 999999
    let includePoison = true
    const seenCursors: Array<Record<string, number>> = []
    const transport = {
      async pull(cursors: Record<string, number>, options: { limit: number }) {
        seenCursors.push({ ...cursors })
        const rows = srv.pull('a1b2c3d4-1111-4222-8333-444444444444', cursors, options.limit)
        if (!includePoison) return rows
        includePoison = false
        return [
          ...rows,
          rawPullRow({
            table_name: 'workouts',
            record_key: nextUid(),
            revision: poisonRevision,
            data: 'no-es-objeto' as unknown as Record<string, unknown>,
          }),
          rawPullRow({
            table_name: 'tablaFutura',
            record_key: 'x',
            revision: poisonRevision + 1,
            data: { ok: true },
          }),
        ]
      },
    }

    const result = await pullTo(srv, { db, transport }).pull()
    expect(result.status).toBe('done')
    expect(await rowsOf(db, 'bodyWeight')).toHaveLength(1)
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
    expect(await cursorOf(db, 'bodyWeight')).toBeGreaterThan(0)
    // La tabla workouts tiene una fila bloqueada: su cursor aplicado no avanza.
    expect(await cursorOf(db, 'workouts')).toBe(0)
    const retries = await retryRows(db)
    expect(retries.map((r) => `${r.tableName}:${r.reason}`).sort()).toEqual([
      'tablaFutura:unknown_table',
      'workouts:invalid_data',
    ])
    expect(result.pendingRetries).toBe(2)

    // El siguiente ciclo usa traversal (incluye las revisiones envenenadas) y no se traba.
    const second = await pullTo(srv, { db, transport }).pull()
    expect(second.status).toBe('done')
    expect(seenCursors[1]?.workouts).toBeGreaterThanOrEqual(poisonRevision)
    expect(seenCursors[1]?.tablaFutura).toBeGreaterThanOrEqual(poisonRevision + 1)
    expect(await retryRows(db)).toHaveLength(2)
  })

  it('un slug de catálogo desconocido deja el entreno sin rutina y un ítem en reintento que se resuelve al actualizar el catálogo', async () => {
    const db = await openAccount()
    await seedLocal(db, 'exercises', [
      { id: 7, slug: 'sentadilla', name: 'Sentadilla', muscleGroup: 'piernas', equipment: ['barra'], instructions: '' },
    ])
    const srv = server()
    const workoutUid = nextUid()
    const itemUid = nextUid()
    pushRemote(srv, [
      workoutWire(workoutUid, { uid: workoutUid, client_updated_at: T0 }, {
        routineSlug: 'rutina-futura',
        dayIndex: 1,
        updatedAt: T0,
      }),
      makeWire('routineItems', itemUid, {
        uid: itemUid,
        routineSlug: 'rutina-futura',
        dayIndex: 1,
        exerciseId: 999,
        exerciseSlug: 'sentadilla',
        targetSets: 3,
        targetReps: 8,
        restSec: 60,
        order: 0,
        updatedAt: T0,
      }, { uid: itemUid }),
    ])

    const first = await pullTo(srv, { db }).pull()
    expect(first.status).toBe('done')
    const workouts = await rowsOf(db, 'workouts')
    expect(workouts).toHaveLength(1)
    expect(workouts[0]).toMatchObject({
      uid: workoutUid,
      routineId: null,
      routineDayId: null,
      routineSlug: 'rutina-futura',
      dayIndex: 1,
    })
    expect(await rowsOf(db, 'routineItems')).toEqual([])
    expect(await cursorOf(db, 'routineItems')).toBe(0)
    let retries = await retryRows(db)
    expect(retries.map((r) => `${r.tableName}:${r.kind}`).sort()).toEqual([
      'routineItems:blocked',
      'workouts:remap',
    ])

    // La app se actualiza: ahora el catálogo sí tiene la rutina y el día.
    await seedLocal(db, 'routines', [
      { id: 500, slug: 'rutina-futura', title: 'Futura', objective: 'fuerza', level: 'principiante', description: '', daysCount: 2, isCustom: false },
    ])
    await seedLocal(db, 'routineDays', [
      { id: 501, routineId: 500, dayIndex: 1, name: 'Día 2' },
    ])

    const second = await pullTo(srv, { db }).pull()
    expect(second.status).toBe('done')
    expect(await retryRows(db)).toEqual([])
    const attached = (await rowsOf(db, 'workouts'))[0]
    expect(attached).toMatchObject({ routineId: 500, routineDayId: 501 })
    const items = await rowsOf(db, 'routineItems')
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ routineDayId: 501, exerciseId: 7 })
    expect(await cursorOf(db, 'routineItems')).toBeGreaterThan(0)
  })
})

describe('índices únicos locales', () => {
  it('un uid remoto que ya usa otra fila local no hace fallar la página (per-day y claimKey)', async () => {
    const db = await openAccount()
    const sharedWeightUid = nextUid()
    const sharedClaimUid = nextUid()
    await seedLocal(db, 'bodyWeight', [
      { id: 2, uid: sharedWeightUid, localDate: '2026-12-02', weightKg: 77, createdAt: T0, updatedAt: T0 },
    ])
    await seedLocal(db, 'achievementClaims', [
      {
        id: 8,
        uid: sharedClaimUid,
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
    pushRemote(srv, [
      weightWire('2026-12-03', 76, { uid: sharedWeightUid }, { updatedAt: T1 }),
      makeWire('achievementClaims', 'racha-8:once', {
        uid: sharedClaimUid,
        achievementId: 'racha-8',
        claimKey: 'racha-8:once',
        cycleKey: 'once',
        earnedLocalDate: '2026-12-02',
        criteriaVersion: 'v1',
        createdAt: T0,
        updatedAt: T1,
      }),
    ])

    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(await retryRows(db)).toEqual([])
    const weights = await rowsOf(db, 'bodyWeight')
    expect(weights).toHaveLength(2)
    expect(weights.find((w) => w.localDate === '2026-12-02')?.uid).toBe(sharedWeightUid)
    expect(weights.find((w) => w.localDate === '2026-12-03')?.uid).not.toBe(sharedWeightUid)
    const claims = await rowsOf(db, 'achievementClaims')
    expect(claims).toHaveLength(2)
    expect(claims.find((c) => c.claimKey === 'racha-4:once')?.uid).toBe(sharedClaimUid)
    expect(claims.find((c) => c.claimKey === 'racha-8:once')?.uid).not.toBe(sharedClaimUid)
    expect(await cursorOf(db, 'bodyWeight')).toBeGreaterThan(0)
  })
})
