// Propósito: F147 S4/S2/S1 — upgrade real v20 → v22 (v21 incluida) sobre las 7 tablas de sync, aislamiento del id numérico y generación v7 en las filas nuevas.
// Cubre: F147 S4
// F147 S4/S2/S1 — upgrade real v20 → v22 (v21 incluida) sobre las 7 tablas de sync, aislamiento
// del id numérico y generación v7 en las filas nuevas. `updatedAt` se conserva:
// asignar uid no es una edición de contenido (syncHooks).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { SYNC_TABLES } from '@/data/repositories/dexie/schema'
import { isUidV7, newUid } from '@/data/repositories/dexie/uid'
import { backfillUidV7 } from '@/data/migrations/backfillUidV7'
import { profileRepo } from '@/data/repositories/dexie/profileRepo'

const DB = 'GymLabDB'
const V4 = '3f6a1b2c-4d5e-4f60-8a1b-2c3d4e5f6a7b'
const V7 = '0199c3b4-a800-7000-8000-000000000000'
const OLD = '2026-10-01T10:00:00.000Z'

const STORES = {
  workouts: 'id, startedAt, routineId, localDate, &uid, updatedAt',
  workoutSets: 'id, workoutId, exerciseId, &uid, updatedAt',
  routines: 'id, slug, objective, level, &uid, updatedAt',
  routineDays: 'id, routineId, &uid, updatedAt',
  routineItems: 'id, routineDayId, exerciseId, &uid, updatedAt',
  bodyWeight: 'id, localDate, &uid, updatedAt',
  profile: 'id, &uid, updatedAt',
}

type Row = Record<string, unknown>

const seed: Record<string, Row[]> = {
  workouts: [
    { id: 1, startedAt: OLD, localDate: '2026-10-01', notes: 'v4', uid: V4, updatedAt: OLD },
    { id: 2, startedAt: OLD, localDate: '2026-10-02', notes: 'missing', updatedAt: OLD },
    { id: 3, startedAt: OLD, localDate: '2026-10-03', notes: 'v7', uid: V7, updatedAt: OLD },
  ],
  workoutSets: [
    {
      id: 10,
      workoutId: 1,
      exerciseId: 1,
      setNumber: 1,
      weightKg: 20,
      reps: 10,
      completed: true,
      createdAt: OLD,
      updatedAt: OLD,
    },
  ],
  routines: [{ id: 1, slug: 'r', objective: 'x', level: 'y', updatedAt: OLD }],
  routineDays: [{ id: 1, routineId: 1, dayIndex: 0, name: 'd', updatedAt: OLD }],
  routineItems: [
    {
      id: 1,
      routineDayId: 1,
      exerciseId: 1,
      targetSets: 1,
      targetReps: 1,
      restSec: 1,
      order: 0,
      updatedAt: OLD,
    },
  ],
  bodyWeight: [{ id: 1, localDate: '2026-09-01', weightKg: 80, createdAt: OLD, updatedAt: OLD }],
  profile: [
    { id: 1, displayName: 'Atleta', weeklyGoal: 3, createdAt: OLD, userId: V4, uid: V4, updatedAt: OLD },
  ],
}

const seedV20 = async (): Promise<void> => {
  const legacy = new Dexie(DB)
  legacy.version(20).stores(STORES)
  await legacy.open()
  for (const name of SYNC_TABLES) await legacy.table(name).bulkAdd(seed[name])
  legacy.close()
}

const rows = async (name: string): Promise<Row[]> =>
  ((await db.table(name).toArray()) as Row[]).sort((a, b) => Number(a.id) - Number(b.id))

const uids = async (): Promise<Record<string, unknown[]>> => {
  const out: Record<string, unknown[]> = {}
  for (const name of SYNC_TABLES) out[name] = (await rows(name)).map((row) => row.uid)
  return out
}

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB)
})

afterEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB)
})

describe('F147 S4 — v20 → v22 (v21 incluida) sobre las 7 tablas de sync', () => {
  it('asigna v7 a todas, conserva payload, updatedAt y el v7 ya asignado', async () => {
    await seedV20()

    await db.open()

    expect(db.verno).toBeGreaterThanOrEqual(22)
    for (const name of SYNC_TABLES) {
      const table = await rows(name)
      expect(table).toHaveLength(seed[name].length)

      const tableUids = table.map((row) => String(row.uid ?? ''))
      expect(tableUids.every((uid) => isUidV7(uid))).toBe(true)
      expect(new Set(tableUids).size).toBe(tableUids.length)

      const seeded = new Map(seed[name].map((row) => [row.id, row]))
      for (const row of table) {
        const before = seeded.get(row.id)!
        for (const key of Object.keys(before)) {
          if (key === 'uid') continue
          expect(row[key]).toEqual(before[key])
        }
      }
    }

    expect((await db.workouts.get(3))?.uid).toBe(V7)
    expect((await db.workouts.get(1))?.uid).not.toBe(V4)
    expect((await db.profile.get(1))?.userId).toBe(V4)
  })

  it('es idempotente: correrla otra vez no cambia ningún uid', async () => {
    await seedV20()
    await db.open()

    const before = await uids()
    await db.transaction('rw', SYNC_TABLES.map((name) => db.table(name)), (tx) =>
      backfillUidV7(tx)
    )

    expect(await uids()).toEqual(before)
  })

  it('mantiene id como PK numérica y uid como índice único en las 7 tablas', async () => {
    await db.open()

    for (const name of SYNC_TABLES) {
      const table = db.table(name)
      expect(table.schema.primKey.keyPath).toBe('id')
      expect(table.schema.primKey.auto).toBe(false)
      expect(table.schema.indexes.find((index) => index.name === 'uid')?.unique).toBe(true)
    }
  })
})

describe('F147 S1 — las filas nuevas nacen v7', () => {
  it('los hooks asignan v7 en las 7 tablas y el perfil usa un userId v7', async () => {
    await db.open()

    for (const name of SYNC_TABLES) {
      await db.table(name).add({ ...seed[name][0], id: 99, uid: undefined })
      const stored = await db.table(name).get(99)
      expect(isUidV7(String(stored.uid)), name).toBe(true)
    }

    const profile = await profileRepo.ensure()
    expect(isUidV7(profile.userId)).toBe(true)
    expect(isUidV7(String(profile.uid))).toBe(true)
  })

  it('un cambio de contenido mueve updatedAt; asignar solo uid no', async () => {
    await db.open()
    await db.workouts.add({
      id: 1,
      startedAt: OLD,
      finishedAt: null,
      routineId: null,
      routineDayId: null,
      localDate: '2026-10-01',
      notes: '',
    })
    const created = await db.workouts.get(1)

    await db.workouts.update(1, { uid: newUid() })
    const afterUid = await db.workouts.get(1)
    expect(afterUid?.updatedAt).toBe(created?.updatedAt)

    await new Promise((resolve) => setTimeout(resolve, 5))
    await db.workouts.update(1, { localDate: '2026-10-02' })
    const afterContent = await db.workouts.get(1)
    expect((afterContent?.updatedAt ?? '') > (created?.updatedAt ?? '')).toBe(true)
  })
})
