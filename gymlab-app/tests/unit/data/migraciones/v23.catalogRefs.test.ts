// Propósito: Las referencias a rutinas del catálogo viajan por slug + dayIndex (C2), porque los ids numéricos del seed no son identidad entre dispositivos.
// Cubre: F148.5
// F148.5 (d): las referencias a rutinas del catálogo viajan por slug + dayIndex (C2),
// porque los ids numéricos del seed no son identidad entre dispositivos.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { workoutRepo } from '@/data/repositories/dexie/workoutRepo'
import { activeProgramRepo } from '@/data/repositories/dexie/activeProgramRepo'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import { CUSTOM_ID_BASE as REPO_CUSTOM_ID_BASE } from '@/data/repositories/dexie/routineRepo'

const DB_NAME = 'GymLabDB'
const V22_STORES = {
  routines: 'id, slug, objective, level, &uid, updatedAt',
  routineDays: 'id, routineId, &uid, updatedAt',
  workouts: 'id, startedAt, routineId, localDate, &uid, updatedAt',
  activeProgram: 'id, routineId',
  meta: 'key',
}
const ROUTINES = [
  { id: 1, slug: 'ppl-volumen', uid: 'r1' },
  { id: CUSTOM_ID_BASE, slug: 'mi-rutina', uid: 'r2' },
]
const DAYS = [
  { id: 5, routineId: 1, dayIndex: 2, uid: 'd1' },
  { id: CUSTOM_ID_BASE + 1, routineId: CUSTOM_ID_BASE, dayIndex: 0, uid: 'd2' },
]
const W = (id: number, routineId: number | null, routineDayId: number | null) => ({
  id,
  startedAt: `2026-12-0${id}T10:00:00.000Z`,
  localDate: `2026-12-0${id}`,
  routineId,
  routineDayId,
  uid: `w${id}`,
})

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
}
beforeEach(reset)
afterEach(reset)

describe('CUSTOM_ID_BASE', () => {
  it('vive en el dominio y el repo de rutinas reexporta el mismo valor', () => {
    expect(CUSTOM_ID_BASE).toBe(10000)
    expect(REPO_CUSTOM_ID_BASE).toBe(CUSTOM_ID_BASE)
  })
})

describe('migración v23: referencias al catálogo', () => {
  it('agrega routineSlug/dayIndex solo a lo que apunta al catálogo y cuenta los huérfanos', async () => {
    const legacy = new Dexie(DB_NAME)
    legacy.version(22).stores(V22_STORES)
    await legacy.open()
    await legacy.table('routines').bulkAdd(ROUTINES)
    await legacy.table('routineDays').bulkAdd(DAYS)
    await legacy.table('workouts').bulkAdd([
      W(1, 1, 5),
      W(2, CUSTOM_ID_BASE, CUSTOM_ID_BASE + 1),
      W(3, null, null),
      W(4, 77, 88),
    ])
    await legacy.table('activeProgram').add({ id: 1, routineId: 1, startDate: '2026-12-01' })
    legacy.close()

    await db.open()
    const byId = new Map((await db.table('workouts').toArray()).map((w) => [w.id, w]))
    expect(byId.get(1)).toMatchObject({ routineSlug: 'ppl-volumen', dayIndex: 2, routineId: 1, routineDayId: 5 })
    expect(byId.get(2)).not.toHaveProperty('routineSlug')
    expect(byId.get(3)).not.toHaveProperty('routineSlug')
    expect(byId.get(4)).toMatchObject({ routineId: 77 })
    expect(byId.get(4)).not.toHaveProperty('routineSlug')
    expect((await db.table('activeProgram').get(1))?.routineSlug).toBe('ppl-volumen')
    const unresolved = await db.table('meta').get('migrationV23Unresolved')
    expect(JSON.parse(unresolved.value)).toEqual({ workouts: 1 })
  })
})

describe('migración v23: bordes (verificador)', () => {
  it('dayIndex 0 se escribe, un día de otra rutina no, y un slug existente no se pisa', async () => {
    const legacy = new Dexie(DB_NAME)
    legacy.version(22).stores(V22_STORES)
    await legacy.open()
    await legacy.table('routines').bulkAdd([...ROUTINES, { id: 2, slug: 'full-body', uid: 'r3' }])
    await legacy.table('routineDays').bulkAdd([...DAYS, { id: 6, routineId: 2, dayIndex: 0, uid: 'd3' }])
    await legacy.table('workouts').bulkAdd([
      W(1, 2, 6),
      W(2, 1, 6),
      { ...W(3, 1, 5), routineSlug: 'legacy-slug', dayIndex: 7 },
    ])
    legacy.close()

    await db.open()
    const byId = new Map((await db.table('workouts').toArray()).map((w) => [w.id, w]))
    expect(byId.get(1)).toMatchObject({ routineSlug: 'full-body', dayIndex: 0 })
    expect(byId.get(2)).toMatchObject({ routineSlug: 'ppl-volumen' })
    expect(byId.get(2)).not.toHaveProperty('dayIndex')
    expect(byId.get(3)).toMatchObject({ routineSlug: 'legacy-slug', dayIndex: 7 })
  })
})

describe('escrituras nuevas', () => {
  beforeEach(async () => {
    await db.open()
    await db.table('routines').bulkAdd(ROUTINES)
    await db.table('routineDays').bulkAdd(DAYS)
  })

  const base = { startedAt: '2026-12-10T10:00:00.000Z', finishedAt: null, localDate: '2026-12-10', notes: '' }

  it('un entreno de una rutina del catálogo guarda routineSlug y dayIndex', async () => {
    const id = await workoutRepo.create({ ...base, routineId: 1, routineDayId: 5 })
    expect(await db.table('workouts').get(id)).toMatchObject({ routineSlug: 'ppl-volumen', dayIndex: 2 })
  })

  it('un entreno de rutina propia o libre no guarda slug', async () => {
    const own = await workoutRepo.create({ ...base, routineId: CUSTOM_ID_BASE, routineDayId: CUSTOM_ID_BASE + 1 })
    const free = await workoutRepo.create({ ...base, routineId: null, routineDayId: null })
    expect(await db.table('workouts').get(own)).not.toHaveProperty('routineSlug')
    expect(await db.table('workouts').get(free)).not.toHaveProperty('routineSlug')
  })

  it('activar un programa del catálogo guarda routineSlug', async () => {
    await activeProgramRepo.set({ routineId: 1, startDate: '2026-12-10', weekdays: [1, 3, 5], createdAt: 'x' } as never)
    expect((await activeProgramRepo.get())?.routineSlug).toBe('ppl-volumen')
  })

  it('crear un entreno del catálogo dentro de una transacción sin routines no aborta (queda sin slug)', async () => {
    let id = 0
    await db.transaction('rw', [db.workouts], async () => {
      id = await workoutRepo.create({ ...base, routineId: 1, routineDayId: 5 })
    })
    const row = await db.table('workouts').get(id)
    expect(row).toMatchObject({ routineId: 1, routineDayId: 5 })
    expect(row).not.toHaveProperty('routineSlug')
  })

  it('dentro de una transacción que incluye el catálogo sí guarda el slug', async () => {
    let id = 0
    await db.transaction('rw', [db.workouts, db.routines, db.routineDays], async () => {
      id = await workoutRepo.create({ ...base, routineId: 1, routineDayId: 5 })
    })
    expect(await db.table('workouts').get(id)).toMatchObject({ routineSlug: 'ppl-volumen', dayIndex: 2 })
  })
})


describe('restaurar una copia anterior a v23', () => {
  it('completa routineSlug/dayIndex de los entrenos y el programa sin pisar su updatedAt', async () => {
    const { importBackup } = await import('@/data/backup')
    await db.open()
    const OLD = '2025-01-01T08:00:00.000Z'
    await importBackup({
      app: 'GymLab',
      version: 1,
      schemaVersion: 22,
      exportedAt: OLD,
      tables: {
        routines: ROUTINES,
        routineDays: DAYS,
        workouts: [{ ...W(1, 1, 5), updatedAt: OLD }, W(2, CUSTOM_ID_BASE, CUSTOM_ID_BASE + 1)],
        activeProgram: [{ id: 1, routineId: 1, startDate: '2025-01-01' }],
      },
    })
    const w1 = await db.table('workouts').get(1)
    expect(w1).toMatchObject({ routineSlug: 'ppl-volumen', dayIndex: 2, updatedAt: OLD })
    expect(await db.table('workouts').get(2)).not.toHaveProperty('routineSlug')
    expect((await db.table('activeProgram').get(1))?.routineSlug).toBe('ppl-volumen')
  })
})
