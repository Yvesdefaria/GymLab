// Propósito: Casos de borde de la captura U3: transacciones con varias mutaciones del mismo registro, bulkPut/modify, fallos de outbox en edición y borrado, clear de singletons/notas, upsert que limpia tombstone, filas del seed excluidas, cambio de identidad y delete inexistente.
// Cubre: F150 U3 (advisories R2/P1/P2/P4–P8, diseño §4.1–§4.2) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/outboxEdgeCases.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { clearSyncState, closeOpened, openAccountDb } from '../../../helpers/sincronizacion/syncDb'

const OLD = '2025-01-01T08:00:00.000Z'
type Row = Record<string, unknown>

const rows = async (db: GymLabDB, table: string): Promise<Row[]> =>
  (await db.table(table).toArray()) as Row[]
const outbox = (db: GymLabDB): Promise<Row[]> => rows(db, 'syncOutbox')
const tombstones = (db: GymLabDB): Promise<Row[]> => rows(db, 'syncTombstones')

const workout = (id: number, over: Row = {}): Row => ({
  id,
  startedAt: OLD,
  finishedAt: null,
  routineId: null,
  routineDayId: null,
  localDate: `2026-12-${String(id).padStart(2, '0')}`,
  notes: `w${id}`,
  ...over,
})

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('outbox · casos de borde', () => {
  it('P1: alta + edición + borrado en una transacción deja una sola entrada delete y un tombstone', async () => {
    const db = await openAccountDb()
    await db.transaction('rw', [db.workouts], async () => {
      await db.table('workouts').add(workout(1))
      await db.table('workouts').update(1, { notes: 'editado' })
      await db.table('workouts').delete(1)
    })
    const entries = await outbox(db)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ tableName: 'workouts', op: 'delete', status: 'pending' })
    const stones = await tombstones(db)
    expect(stones).toHaveLength(1)
    expect(stones[0]).toMatchObject({ tableName: 'workouts', recordKey: entries[0].recordKey })
  })

  it('P2: bulkPut y Collection.modify encolan una vez por registro sin duplicar', async () => {
    const db = await openAccountDb()
    await db.table('workouts').bulkPut([workout(1), workout(2)])
    expect(await outbox(db)).toHaveLength(2)
    const before = (await db.table('workouts').get(1)) as Row
    await new Promise((resolve) => setTimeout(resolve, 2))
    const modified = await db.table('workouts').where('id').equals(1).modify({ notes: 'mod' })
    expect(modified).toBe(1)
    const after = (await db.table('workouts').get(1)) as Row
    const entry = (await outbox(db)).find((item) => item.recordKey === before.uid)!
    expect(entry).toMatchObject({ op: 'upsert', clientUpdatedAt: after.updatedAt })
    expect(entry.clientUpdatedAt).not.toBe(before.updatedAt)
    expect(await outbox(db)).toHaveLength(2)
  })

  it('cada versión de la outbox estrena sendId y el borrado también', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workout(1))
    const [first] = await outbox(db)
    expect(typeof first.sendId).toBe('string')
    expect((first.sendId as string).length).toBeGreaterThan(0)
    await new Promise((resolve) => setTimeout(resolve, 2))
    await db.table('workouts').update(1, { notes: 'editado' })
    const [second] = await outbox(db)
    expect(typeof second.sendId).toBe('string')
    expect(second.sendId).not.toBe(first.sendId)
    await db.table('workouts').delete(1)
    const entries = await outbox(db)
    expect(entries).toHaveLength(1)
    expect(entries[0].op).toBe('delete')
    expect(typeof entries[0].sendId).toBe('string')
    expect(entries[0].sendId).not.toBe(second.sendId)
  })

  it('P4: si la outbox falla en una edición, la fila y la outbox quedan intactas', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workout(1, { notes: 'original' }))
    const beforeRow = (await db.table('workouts').get(1)) as Row
    const beforeEntries = await outbox(db)
    const proto = IDBObjectStore.prototype
    const originalPut = proto.put
    proto.put = function (this: IDBObjectStore, ...args: Parameters<typeof originalPut>) {
      if (this.name === 'syncOutbox') throw new DOMException('sin espacio', 'QuotaExceededError')
      return originalPut.apply(this, args)
    }
    try {
      await expect(db.table('workouts').update(1, { notes: 'cambio' })).rejects.toBeTruthy()
    } finally {
      proto.put = originalPut
    }
    expect((await db.table('workouts').get(1)) as Row).toEqual(beforeRow)
    expect(await outbox(db)).toEqual(beforeEntries)
  })

  it('P5: si la outbox falla en un borrado, la fila sigue y no hay tombstone', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workout(1))
    const beforeEntries = await outbox(db)
    const proto = IDBObjectStore.prototype
    const originalPut = proto.put
    proto.put = function (this: IDBObjectStore, ...args: Parameters<typeof originalPut>) {
      if (this.name === 'syncOutbox') throw new DOMException('sin espacio', 'QuotaExceededError')
      return originalPut.apply(this, args)
    }
    try {
      await expect(db.table('workouts').delete(1)).rejects.toBeTruthy()
    } finally {
      proto.put = originalPut
    }
    expect(await db.table('workouts').count()).toBe(1)
    expect(await outbox(db)).toEqual(beforeEntries)
    expect(await tombstones(db)).toHaveLength(0)
  })

  it('P6: clear de activeProgram y exerciseNotes encola borrados con su identidad', async () => {
    const db = await openAccountDb()
    await db.table('activeProgram').add({
      id: 1,
      routineId: 1,
      startDate: '2026-01-01',
      weekdays: [1],
      createdAt: OLD,
    })
    await db.table('exerciseNotes').add({ exerciseId: 9, note: 'nota' })
    await clearSyncState(db)
    await db.table('activeProgram').clear()
    await db.table('exerciseNotes').clear()
    const entries = await outbox(db)
    expect(entries).toHaveLength(2)
    expect(entries.every((entry) => entry.op === 'delete')).toBe(true)
    expect(entries.find((entry) => entry.tableName === 'activeProgram')).toMatchObject({
      recordKey: '1',
    })
    expect(entries.find((entry) => entry.tableName === 'exerciseNotes')).toMatchObject({
      recordKey: 'ex:9',
    })
    const stones = await tombstones(db)
    expect(stones.find((stone) => stone.tableName === 'exerciseNotes')).toMatchObject({
      data: { exerciseId: 9 },
    })
  })

  it('P7: recrear un registro tras borrarlo deja upsert pending y limpia el tombstone local', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workout(1, { uid: 'w-recreado' }))
    await db.table('workouts').delete(1)
    expect(await tombstones(db)).toHaveLength(1)

    await db.table('workouts').add(workout(2, { uid: 'w-recreado', localDate: '2026-12-02' }))
    const entries = await outbox(db)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      recordKey: 'w-recreado',
      op: 'upsert',
      status: 'pending',
      attempts: 0,
    })
    expect(await tombstones(db)).toHaveLength(0)
  })

  it('P8: rutinas/días/ítems del seed y plantillas builtIn no encolan altas ni ediciones', async () => {
    const db = await openAccountDb()
    await db.table('routines').add({
      id: 1,
      slug: 'seed-routine',
      title: 'Seed',
      objective: 'fuerza',
      level: 'principiante',
      description: '',
      daysCount: 1,
      isCustom: false,
    })
    await db.table('routineDays').add({ id: 2, routineId: 1, dayIndex: 0, name: 'Día seed' })
    await db.table('routineItems').add({
      id: 3,
      routineDayId: 2,
      exerciseId: 1,
      targetSets: 3,
      targetReps: 8,
      restSec: 60,
      order: 0,
    })
    await db.table('workoutTemplates').add({
      id: 1,
      name: 'BuiltIn',
      category: 'fuerza',
      isBuiltIn: true,
      createdAt: OLD,
    })
    await db.table('routines').update(1, { title: 'Seed editada' })
    expect(await outbox(db)).toHaveLength(0)
    expect(await tombstones(db)).toHaveLength(0)
  })

  it('R2: cambiar la clave natural con put deja tombstone de la clave vieja y upsert de la nueva', async () => {
    const db = await openAccountDb()
    await db.table('bodyWeight').add({
      id: 1,
      localDate: '2026-12-01',
      weightKg: 80,
      createdAt: OLD,
    })
    await clearSyncState(db)
    await db.table('bodyWeight').put({
      id: 1,
      uid: ((await db.table('bodyWeight').get(1)) as Row).uid,
      localDate: '2026-12-02',
      weightKg: 81,
      createdAt: OLD,
    })
    const entries = await outbox(db)
    expect(entries).toHaveLength(2)
    expect(entries.find((entry) => entry.op === 'delete')).toMatchObject({
      recordKey: '2026-12-01',
    })
    expect(entries.find((entry) => entry.op === 'upsert')).toMatchObject({
      recordKey: '2026-12-02',
    })
    expect((await tombstones(db))[0]).toMatchObject({
      recordKey: '2026-12-01',
      data: { localDate: '2026-12-01' },
    })
  })

  it('un put sin cambios de contenido y un delete inexistente no encolan nada', async () => {
    const db = await openAccountDb()
    await db.table('workouts').add(workout(1))
    const stored = (await db.table('workouts').get(1)) as Row
    await clearSyncState(db)
    await db.table('workouts').put(stored as never)
    await db.table('workouts').delete(999)
    expect(await outbox(db)).toHaveLength(0)
    expect(await tombstones(db)).toHaveLength(0)
  })
})
