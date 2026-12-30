// Propósito: Cada alta/edición/borrado en las 21 identidades sincronizables encola una sola entrada en la outbox (coalescida por tabla+clave), borrar supersede el upsert y deja tombstone con identidad; migración/restauración/aplicación remota no encolan; clear() fuera de restauración encola borrados; un fallo de la outbox aborta la escritura del usuario; el gate apaga la captura sin cuenta o con ACCOUNTS_UI_ENABLED apagado.
// Cubre: F150 U3 (S2–S4, diseño §4.1–§4.2, §8 U3) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/outboxHooks.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import {
  markRemoteApplyTransaction,
  markRestoreTransaction,
} from '@/data/repositories/dexie/syncHooks'
import { deleteWorkoutSession } from '@/data/workoutDeletion'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { SYNC_TABLE_IDENTITIES, recordIdentity } from '@/domain/recordIdentity'
import { SUPPLEMENT_SEED } from '@/domain/supplements'
import {
  clearSyncState,
  closeOpened,
  openAccountDb,
  openAnonDb,
} from '../../../helpers/sincronizacion/syncDb'

const OLD = '2025-01-01T08:00:00.000Z'
const STARTED_AT = Date.now()

const isRecent = (value: unknown): boolean => {
  const time = Date.parse(value as string)
  return time >= STARTED_AT && time <= Date.now()
}

type Row = Record<string, unknown>

const rows = async (db: GymLabDB, table: string): Promise<Row[]> =>
  (await db.table(table).toArray()) as Row[]

const outbox = (db: GymLabDB): Promise<Row[]> => rows(db, 'syncOutbox')
const tombstones = (db: GymLabDB): Promise<Row[]> => rows(db, 'syncTombstones')

const workoutRow = (over: Row = {}): Row => ({
  id: 1,
  startedAt: OLD,
  finishedAt: null,
  routineId: null,
  routineDayId: null,
  localDate: '2026-12-01',
  notes: 'sesión',
  ...over,
})

const representativeRow = (table: string, index: number): Row => {
  switch (table) {
    case 'workouts':
      return workoutRow({ id: 1 })
    case 'workoutSets':
      return {
        id: 1,
        workoutId: 1,
        exerciseId: 1,
        setNumber: 1,
        weightKg: 80,
        reps: 5,
        completed: true,
      }
    case 'routines':
      return {
        id: 10001,
        slug: 'mi-rutina',
        title: 'Mía',
        objective: 'fuerza',
        level: 'principiante',
        description: '',
        daysCount: 1,
        isCustom: true,
      }
    case 'routineDays':
      return { id: 10002, routineId: 10001, dayIndex: 0, name: 'Día 1' }
    case 'routineItems':
      return {
        id: 10003,
        routineDayId: 10002,
        exerciseId: 1,
        targetSets: 3,
        targetReps: 8,
        restSec: 60,
        order: 0,
      }
    case 'bodyWeight':
      return { id: 1, localDate: '2026-12-01', weightKg: 80, createdAt: OLD }
    case 'profile':
      return { id: 1, displayName: 'Atleta', weeklyGoal: 3 }
    case 'bodyMeasurements':
      return { id: 1, localDate: '2026-12-01', waistCm: 80, createdAt: OLD }
    case 'skinfolds':
      return { id: 1, localDate: '2026-12-01', tricepsMm: 10, createdAt: OLD }
    case 'dailySteps':
      return { id: 1, localDate: '2026-12-01', steps: 8000, distanceKm: 5, calories: 200, source: 'manual' }
    case 'mealEntries':
      return { id: 1, localDate: '2026-12-01', mealType: 'lunch', items: [], createdAt: OLD }
    case 'foods':
      return { id: 1, name: 'Avena', foodKey: 'avena', kcal: 389, proteinG: 17, carbsG: 66, fatG: 7, category: 'cereal' }
    case 'sessionJournals':
      return { id: 1, workoutId: 1, energy: 4, sleep: 3, mood: 4, soreness: 2, createdAt: OLD }
    case 'benchmarkResults':
      return { id: 1, exercise: 'sentadilla', weightKg: 100, reps: 5, e1rm: 115, bodyWeightKg: 80, testedAt: OLD }
    case 'periodizationPlans':
      return {
        id: 1,
        name: 'Bloque',
        startDate: '2026-01-01',
        mesocycles: [],
        isActive: true,
        createdAt: OLD,
      }
    case 'workoutTemplates':
      return { id: 1, name: 'Plantilla', category: 'fuerza', isBuiltIn: false, createdAt: OLD }
    case 'supplements':
      return { id: 1, name: 'Suplemento propio', dose: '1g', frequency: 'diario', active: true, createdAt: OLD }
    case 'achievementClaims':
      return {
        achievementId: 'racha-siete',
        claimKey: 'racha-siete:streak:2026-12-01',
        cycleKey: 'streak:2026-12-01',
        earnedLocalDate: '2026-12-01',
        criteriaVersion: '1',
        createdAt: OLD,
      }
    case 'activeProgram':
      return { id: 1, routineId: 1, startDate: '2026-01-01', weekdays: [1], createdAt: OLD }
    case 'exerciseNotes':
      return { exerciseId: index, note: 'nota' }
    case 'meta':
      return { key: 'profileName', value: 'Ana' }
    default:
      throw new Error(`tabla sin fila de prueba: ${table}`)
  }
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('gate de captura', () => {
  it('con ACCOUNTS_UI_ENABLED apagado no encola aunque la base sea de cuenta', async () => {
    const db = await openAccountDb()
    setAccountsUiEnabledForTests(false)
    await db.table('workouts').add(workoutRow())
    expect(await outbox(db)).toHaveLength(0)
    expect(await tombstones(db)).toHaveLength(0)
  })

  it('con el interruptor encendido pero base anónima (sin sesión) no encola', async () => {
    const db = await openAnonDb()
    await db.table('workouts').add(workoutRow())
    expect(await outbox(db)).toHaveLength(0)
    expect(await tombstones(db)).toHaveLength(0)
  })

  it('con el interruptor encendido y base de cuenta encola pending con la hora de la fila', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workoutRow())
    const stored = (await db.table('workouts').get(1)) as Row
    const [entry] = await outbox(db)
    expect(entry).toMatchObject({
      tableName: 'workouts',
      recordKey: stored.uid,
      uid: stored.uid,
      op: 'upsert',
      clientUpdatedAt: stored.updatedAt,
      status: 'pending',
      attempts: 0,
    })
    expect(typeof entry.seq).toBe('number')
    expect(typeof entry.createdAt).toBe('string')
    expect(await tombstones(db)).toHaveLength(0)
  })
})

describe('las 21 identidades', () => {
  it('cada alta encola exactamente una vez con su clave natural', async () => {
    const db = await openAccountDb()
    for (const [index, { table }] of SYNC_TABLE_IDENTITIES.entries()) {
      await db.table(table).add(representativeRow(table, index + 1) as never)
    }
    const entries = await outbox(db)
    expect(entries).toHaveLength(21)
    for (const { table } of SYNC_TABLE_IDENTITIES) {
      const storedRows = await rows(db, table)
      expect(storedRows, table).toHaveLength(1)
      const stored = storedRows[0]
      const expectedKey = recordIdentity(table, stored)
      expect(expectedKey, table).toBeDefined()
      const entry = entries.find((item) => item.tableName === table)
      expect(entry, table).toBeDefined()
      expect(entry).toMatchObject({
        tableName: table,
        recordKey: expectedKey,
        op: 'upsert',
        clientUpdatedAt: stored.updatedAt,
        status: 'pending',
        attempts: 0,
      })
      if (typeof stored.uid === 'string') expect(entry!.uid).toBe(stored.uid)
    }
  })
})

describe('coalescing y ediciones', () => {
  it('dos ediciones del mismo registro coalescen en una entrada con la última hora', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workoutRow())
    const first = (await outbox(db))[0]
    const createdAt = first.createdAt

    await new Promise((resolve) => setTimeout(resolve, 2))
    await db.table('workouts').update(1, { notes: 'editado 1' })
    await db.table('workouts').update(1, { notes: 'editado 2' })
    const stored = (await db.table('workouts').get(1)) as Row
    const entries = await outbox(db)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      seq: first.seq,
      createdAt,
      recordKey: stored.uid,
      op: 'upsert',
      clientUpdatedAt: stored.updatedAt,
    })
    const firstTime = Date.parse(first.clientUpdatedAt as string)
    const lastTime = Date.parse(stored.updatedAt as string)
    expect(lastTime).toBeGreaterThanOrEqual(firstTime)
  })

  it('un registro distinto crea otra entrada y una edición reabre un failed como pending', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workoutRow())
    await db.table('workouts').add(workoutRow({ id: 2, localDate: '2026-12-02' }))
    const entries = await outbox(db)
    expect(entries).toHaveLength(2)
    const [target] = entries.filter((entry) => entry.recordKey === (entries[0].recordKey as string))
    await db.table('syncOutbox').update(target.seq as number, {
      status: 'failed',
      attempts: 8,
      lastError: 'network',
      nextAttemptAt: '2026-12-22T10:15:00.000Z',
    })
    await db.table('workouts').update(1, { notes: 'reintento manual' })
    const updated = (await outbox(db)).find((entry) => entry.seq === target.seq)!
    expect(updated).toMatchObject({ status: 'pending', attempts: 0, op: 'upsert' })
    expect(updated).not.toHaveProperty('lastError')
    expect(updated).not.toHaveProperty('nextAttemptAt')
  })

  it('editar meta sincronizada con el mismo valor no encola otra vez', async () => {
    const db = await openAccountDb()
    await db.table('meta').add({ key: 'profileName', value: 'Ana' })
    await clearSyncState(db)
    await db.table('meta').put({ key: 'profileName', value: 'Ana' })
    expect(await outbox(db)).toHaveLength(0)
  })
})

describe('borrados y tombstones', () => {
  it('borrar supersede el upsert pendiente y deja tombstone con los campos de identidad', async () => {
    const db = await openAccountDb()
    await db.table('bodyWeight').add({ id: 1, localDate: '2026-12-10', weightKg: 80, createdAt: OLD })
    await db.table('meta').add({ key: 'stepsGoal', value: '8000' })
    await db.table('exerciseNotes').add({ exerciseId: 7, note: 'nota' })
    await db.table('achievementClaims').add(representativeRow('achievementClaims', 1) as never)
    await db.table('supplements').add({ id: 1, ...SUPPLEMENT_SEED[0], createdAt: OLD } as never)
    await db.table('workouts').add(workoutRow())

    await db.table('bodyWeight').delete(1)
    await db.table('meta').delete('stepsGoal')
    await db.table('exerciseNotes').delete(7)
    const claim = (await db.table('achievementClaims').toArray())[0] as Row
    await db.table('achievementClaims').delete(claim.id as number)
    const seed = (await db.table('supplements').get(1)) as Row
    await db.table('supplements').delete(1)
    await db.table('workouts').delete(1)

    const entries = await outbox(db)
    const byTable = new Map(entries.map((entry) => [entry.tableName, entry]))
    expect(entries).toHaveLength(6)
    for (const entry of entries) {
      expect(entry.op, entry.tableName as string).toBe('delete')
      expect(entry.status, entry.tableName as string).toBe('pending')
      expect(entry.attempts, entry.tableName as string).toBe(0)
      expect(entry.deletedAt, entry.tableName as string).toEqual(expect.any(String))
      expect(entry.clientUpdatedAt, entry.tableName as string).toBe(entry.deletedAt)
      expect(isRecent(entry.deletedAt), entry.tableName as string).toBe(true)
    }
    expect(byTable.get('workouts')).toMatchObject({ op: 'delete' })

    const stones = await tombstones(db)
    expect(stones).toHaveLength(6)
    const stoneFor = (table: string) => stones.find((stone) => stone.tableName === table)!
    expect(stoneFor('bodyWeight')).toMatchObject({
      recordKey: '2026-12-10',
      deletedAt: expect.any(String),
      data: { localDate: '2026-12-10' },
    })
    expect(stoneFor('meta')).toMatchObject({ recordKey: 'stepsGoal', data: { key: 'stepsGoal' } })
    expect(stoneFor('exerciseNotes')).toMatchObject({ recordKey: 'ex:7', data: { exerciseId: 7 } })
    expect(stoneFor('achievementClaims')).toMatchObject({
      recordKey: 'racha-siete:streak:2026-12-01',
      data: { claimKey: 'racha-siete:streak:2026-12-01' },
    })
    expect(stoneFor('supplements')).toMatchObject({
      recordKey: recordIdentity('supplements', seed),
      data: { name: SUPPLEMENT_SEED[0].name },
    })
    expect(stoneFor('supplements').recordKey).toMatch(/^seed:/)
    expect(stoneFor('workouts')).toMatchObject({ deletedAt: byTable.get('workouts')!.deletedAt })
    expect(stoneFor('workouts')).not.toHaveProperty('data')
  })

  it('borrar una clave de meta del dispositivo no encola ni deja tombstone', async () => {
    const db = await openAccountDb()
    await db.table('meta').add({ key: 'theme', value: 'dark' })
    await clearSyncState(db)
    await db.table('meta').delete('theme')
    expect(await outbox(db)).toHaveLength(0)
    expect(await tombstones(db)).toHaveLength(0)
  })

  it('clear() fuera de una transacción marcada encola borrados de cada fila sincronizada', async () => {
    const db = await openAccountDb()
    await db.table('workouts').bulkAdd([
      workoutRow({ id: 1, localDate: '2026-12-01' }),
      workoutRow({ id: 2, localDate: '2026-12-02' }),
    ])
    await db.table('meta').add({ key: 'profileName', value: 'Ana' })
    await db.table('meta').add({ key: 'theme', value: 'dark' })
    await clearSyncState(db)

    await db.table('workouts').clear()
    await db.table('meta').clear()

    const entries = await outbox(db)
    expect(entries).toHaveLength(3)
    expect(entries.every((entry) => entry.op === 'delete')).toBe(true)
    expect(entries.filter((entry) => entry.tableName === 'workouts')).toHaveLength(2)
    expect(entries.filter((entry) => entry.tableName === 'meta')).toHaveLength(1)
    const stones = await tombstones(db)
    expect(stones).toHaveLength(3)
    expect(stones.find((stone) => stone.tableName === 'meta')).toMatchObject({
      recordKey: 'profileName',
      data: { key: 'profileName' },
    })
  })
})

describe('supresión de hooks', () => {
  it('una transacción marcada como restauración no encola altas ni clear y conserva updatedAt', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workoutRow({ id: 9, uid: 'w-previo', localDate: '2026-11-09' }))
    await clearSyncState(db)

    await db.transaction('rw', [db.workouts, db.meta], async (tx) => {
      markRestoreTransaction(tx)
      await db.table('workouts').clear()
      await db.table('workouts').add({
        ...workoutRow({ id: 1, uid: 'w-restaurado', updatedAt: OLD }),
      } as never)
      await db.table('meta').put({ key: 'profileName', value: 'Restaurado', updatedAt: OLD })
    })
    expect(await outbox(db)).toHaveLength(0)
    expect(await tombstones(db)).toHaveLength(0)
    expect(((await db.table('workouts').get(1)) as Row).updatedAt).toBe(OLD)
    expect((await db.table('meta').get('profileName'))?.updatedAt).toBe(OLD)
  })

  it('una transacción marcada como aplicación remota no encola altas, ediciones ni borrados', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workoutRow({ id: 1, uid: 'w-local', localDate: '2026-12-01' }))
    await db.table('workouts').add(workoutRow({ id: 2, uid: 'w-remoto', localDate: '2026-12-02' }))
    await clearSyncState(db)

    await db.transaction('rw', [db.workouts], async (tx) => {
      markRemoteApplyTransaction(tx)
      await db.table('workouts').add(
        workoutRow({ id: 3, uid: 'w-nuevo', localDate: '2026-12-03', updatedAt: OLD }) as never,
      )
      await db.table('workouts').update(1, { notes: 'remoto', updatedAt: OLD })
      await db.table('workouts').delete(2)
    })
    const entries = await outbox(db)
    expect(entries).toHaveLength(0)
    expect(await tombstones(db)).toHaveLength(0)
    expect(((await db.table('workouts').get(1)) as Row).updatedAt).toBe(OLD)
    expect(((await db.table('workouts').get(1)) as Row).notes).toBe('remoto')
    expect(((await db.table('workouts').get(3)) as Row).updatedAt).toBe(OLD)
  })
})

describe('atomicidad de la outbox', () => {
  it('si la outbox falla, la escritura del usuario se aborta sin dejar medias escrituras', async () => {
    const db = await openAccountDb()
    const proto = IDBObjectStore.prototype
    const originalPut = proto.put
    proto.put = function (this: IDBObjectStore, ...args: Parameters<typeof originalPut>) {
      if (this.name === 'syncOutbox') throw new DOMException('sin espacio', 'QuotaExceededError')
      return originalPut.apply(this, args)
    }
    try {
      await expect(db.table('workouts').add(workoutRow())).rejects.toBeTruthy()
      expect(await db.table('workouts').count()).toBe(0)
      expect(await outbox(db)).toHaveLength(0)
    } finally {
      proto.put = originalPut
    }

    await db.table('workouts').add(workoutRow())
    expect(await outbox(db)).toHaveLength(1)
  })
})

describe('borrado en cascada derivado de un entreno (S10)', () => {
  it('workoutDeletion solo sube el borrado del workout y aparta series y journal con su contenido', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workoutRow({ id: 1 }))
    await db.table('workoutSets').bulkAdd([
      { id: 1, workoutId: 1, exerciseId: 5, setNumber: 1, weightKg: 80, reps: 5, completed: true },
      { id: 2, workoutId: 1, exerciseId: 5, setNumber: 2, weightKg: 85, reps: 5, completed: true },
    ])
    await db.table('sessionJournals').add({
      id: 1,
      workoutId: 1,
      energy: 4,
      sleep: 3,
      mood: 4,
      soreness: 2,
      createdAt: OLD,
    })
    await clearSyncState(db)

    await deleteWorkoutSession(1, {
      transaction: <T>(scope: () => Promise<T>) =>
        db.transaction(
          'rw',
          [db.workouts, db.workoutSets, db.sessionJournals, db.prs, db.workoutHeartRates],
          scope,
        ),
      workoutSets: {
        getByWorkout: (workoutId: number) =>
          db.workoutSets.where('workoutId').equals(workoutId).toArray(),
        getByExercise: (exerciseId: number) =>
          db.workoutSets.where('exerciseId').equals(exerciseId).toArray(),
        deleteByWorkout: (workoutId: number) =>
          db.workoutSets.where('workoutId').equals(workoutId).delete(),
      },
      sessionJournals: { delete: (id: number) => db.sessionJournals.delete(id) },
      workouts: {
        getById: (id: number) => db.workouts.get(id),
        delete: (id: number) => db.workouts.delete(id),
      },
      heartRates: {
        deleteHeartRateByWorkoutUid: (uid: string) =>
          db.workoutHeartRates.where('workoutUid').equals(uid).delete(),
      },
      prs: { upsert: async () => undefined, deleteByExercise: async () => undefined },
    } as never)

    const entries = await outbox(db)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ tableName: 'workouts', op: 'delete' })
    const stones = await tombstones(db)
    expect(stones.map((s) => s.tableName)).toEqual(['workouts'])
    const parked = (await rows(db, 'syncState')).filter((row) => row.parkedLocal)
    expect(parked).toHaveLength(3)
    expect(parked.map((row) => (row.parkedLocal as Row).tableName).sort()).toEqual([
      'sessionJournals',
      'workoutSets',
      'workoutSets',
    ])
  })
})
