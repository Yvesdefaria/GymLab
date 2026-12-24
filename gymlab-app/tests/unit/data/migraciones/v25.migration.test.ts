// Propósito: v24 → v25 conserva todas las filas y campos, añade updatedAt solo a meta sincronizada y activeProgram, crea periodization.activeUid con un único plan activo (C8) y los hooks sellan ediciones sin pisar migración/restauración.
// Cubre: F150 U2 (S4, C3/C8) · Ejecutar: npx vitest run tests/unit/data/migraciones/v25.migration.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { periodizationRepo } from '@/data/repositories/dexie/periodizationRepo'
import { markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { META_KEYS } from '@/domain/metaKeys'
import { ALL_TABLES } from '@/domain/tableRegistry'
import { storesForVersion } from '../../../helpers/migraciones/historicalSchemas'
import { fixtureRowsForVersion, type Row } from '../../../helpers/migraciones/historicalFixtures'
import { canonicalRows, normalizeRow } from '../../../helpers/migraciones/migrationCompare'

const DB_NAME = 'GymLabDB'
const BACKUP_NAME = 'GymLabBackup'
const OLD = '2025-01-01T08:00:00.000Z'
const STARTED_AT = Date.now()
const ACTIVE_POINTER = META_KEYS['periodization.activeUid']

const isRecent = (value: unknown): boolean => {
  const time = Date.parse(value as string)
  return time >= STARTED_AT && time <= Date.now()
}

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await Dexie.delete(BACKUP_NAME)
}

const seedV24 = async (
  mutate?: (fixture: Record<string, Row[]>) => void,
  only?: Record<string, Row[]>,
): Promise<Record<string, Row[]>> => {
  const fixture = only ?? fixtureRowsForVersion(24)
  mutate?.(fixture)
  const legacy = new Dexie(DB_NAME)
  legacy.version(24).stores(storesForVersion(24))
  await legacy.open()
  for (const [table, rows] of Object.entries(fixture)) {
    if (rows.length > 0) await legacy.table(table).bulkAdd(rows)
  }
  legacy.close()
  return fixture
}

beforeEach(reset)
afterEach(reset)

describe('migración v24 → v25', () => {
  it('conserva todas las tablas, filas y campos y añade updatedAt solo donde corresponde', async () => {
    const fixture = await seedV24((rows) => {
      rows.meta.push(
        { key: 'profileName', value: 'Ana' },
        { key: 'stepsGoal', value: '8000' },
        { key: 'onboardingDone', value: 'true', updatedAt: OLD },
        { key: 'theme', value: 'dark' },
      )
    })

    await db.open()
    expect(db.verno).toBe(27)

    for (const table of ALL_TABLES) {
      if (table === 'meta' || table === 'activeProgram') continue
      const finalRows = (await db.table(table).toArray()) as Row[]
      expect(await canonicalRows(table, finalRows), table).toEqual(
        await canonicalRows(table, fixture[table] ?? []),
      )
    }

    const metaByKey = new Map(
      ((await db.table('meta').toArray()) as Row[]).map((row) => [row.key as string, row]),
    )
    for (const original of fixture.meta) {
      if (original.key === ACTIVE_POINTER) continue
      const final = metaByKey.get(original.key as string)!
      expect(final, `meta/${String(original.key)}`).toBeDefined()
      const { updatedAt: _ua, ...rest } = final
      const { updatedAt: _oa, ...originalRest } = original
      expect(await normalizeRow(rest)).toEqual(await normalizeRow(originalRest))
      if (typeof original.key === 'string' && ['profileName', 'stepsGoal', 'onboardingDone'].includes(original.key)) {
        expect(typeof final.updatedAt, `meta/${original.key} updatedAt`).toBe('string')
        expect(Number.isNaN(Date.parse(final.updatedAt as string))).toBe(false)
        if (typeof original.updatedAt === 'string') expect(final.updatedAt).toBe(original.updatedAt)
      } else {
        expect(final).not.toHaveProperty('updatedAt')
      }
    }

    const pointer = metaByKey.get(ACTIVE_POINTER)
    const plans = (await db.table('periodizationPlans').toArray()) as Row[]
    const active = plans.filter((plan) => plan.isActive === true)
    expect(active).toHaveLength(1)
    expect(pointer, 'meta.periodization.activeUid').toBeDefined()
    expect(pointer!.value).toBe(active[0].uid)
    expect(typeof pointer!.updatedAt).toBe('string')

    const programs = (await db.table('activeProgram').toArray()) as Row[]
    const originalProgram = fixture.activeProgram[0]
    expect(programs).toHaveLength(1)
    expect(await normalizeRow(programs[0])).toEqual(
      await normalizeRow({ ...originalProgram, updatedAt: originalProgram.createdAt }),
    )
  })

  it('C8: con dos planes isActive elige el más reciente, deja uno activo y apunta al ganador', async () => {
    await seedV24(undefined, {
      periodizationPlans: [
        {
          id: 1,
          uid: 'plan-a',
          name: 'A',
          startDate: '2026-01-01',
          mesocycles: [],
          isActive: true,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 2,
          uid: 'plan-b',
          name: 'B',
          startDate: '2026-02-01',
          mesocycles: [],
          isActive: true,
          createdAt: '2026-02-01T00:00:00.000Z',
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
        {
          id: 3,
          uid: 'plan-c',
          name: 'C',
          startDate: '2026-03-01',
          mesocycles: [],
          isActive: false,
          createdAt: '2026-03-01T00:00:00.000Z',
          updatedAt: '2026-03-01T00:00:00.000Z',
        },
      ],
    })

    await db.open()
    const plans = (await db.table('periodizationPlans').toArray()) as Row[]
    expect(plans.map((plan) => [plan.uid, plan.isActive])).toEqual([
      ['plan-a', false],
      ['plan-b', true],
      ['plan-c', false],
    ])
    const pointer = await db.table('meta').get(ACTIVE_POINTER)
    expect(pointer?.value).toBe('plan-b')
    expect(typeof pointer?.updatedAt).toBe('string')

    const derived = await periodizationRepo.getAll()
    expect(derived.filter((plan) => plan.isActive).map((plan) => plan.uid)).toEqual(['plan-b'])
    expect((await periodizationRepo.getActive())?.uid).toBe('plan-b')
  })

  it('C8: si el puntero ya existe manda él sobre los booleanos heredados', async () => {
    await seedV24(undefined, {
      meta: [
        { key: ACTIVE_POINTER, value: 'plan-a' },
        { key: 'theme', value: 'dark' },
      ],
      periodizationPlans: [
        {
          id: 1,
          uid: 'plan-a',
          name: 'A',
          startDate: '2026-01-01',
          mesocycles: [],
          isActive: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 2,
          uid: 'plan-b',
          name: 'B',
          startDate: '2026-02-01',
          mesocycles: [],
          isActive: true,
          createdAt: '2026-02-01T00:00:00.000Z',
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      ],
    })

    await db.open()
    const plans = (await db.table('periodizationPlans').toArray()) as Row[]
    expect(plans.map((plan) => [plan.uid, plan.isActive])).toEqual([
      ['plan-a', true],
      ['plan-b', false],
    ])
    const pointer = await db.table('meta').get(ACTIVE_POINTER)
    expect(pointer?.value).toBe('plan-a')
    expect(isRecent(pointer?.updatedAt)).toBe(true)
  })
})

describe('updatedAt en hooks de meta sincronizada y activeProgram (v25)', () => {
  it('sella altas y ediciones normales; las claves de dispositivo no llevan updatedAt', async () => {
    await db.open()

    await db.table('meta').add({ key: 'profileName', value: 'Ana' })
    const created = await db.table('meta').get('profileName')
    expect(isRecent(created?.updatedAt)).toBe(true)

    await db.table('meta').add({ key: 'theme', value: 'dark' })
    await db.table('meta').put({ key: 'theme', value: 'light' })
    expect(await db.table('meta').get('theme')).not.toHaveProperty('updatedAt')

    await db.table('activeProgram').add({
      id: 1,
      routineId: 1,
      startDate: '2026-01-01',
      weekdays: [1],
      createdAt: OLD,
    })
    const program = await db.table('activeProgram').get(1)
    expect(isRecent(program?.updatedAt)).toBe(true)

    const previous = String(program?.updatedAt)
    await new Promise((resolve) => setTimeout(resolve, 2))
    await db.table('activeProgram').update(1, { deloadActive: true })
    const edited = await db.table('activeProgram').get(1)
    expect(typeof edited?.updatedAt).toBe('string')
    expect(edited?.updatedAt).not.toBe(previous)
    expect(isRecent(edited?.updatedAt)).toBe(true)
  })

  it('escribir una clave sincronizada con el mismo valor no mueve su updatedAt', async () => {
    await db.open()
    await db.table('meta').add({ key: 'profileName', value: 'Ana' })
    const before = await db.table('meta').get('profileName')
    expect(typeof before?.updatedAt).toBe('string')

    await new Promise((resolve) => setTimeout(resolve, 2))
    await db.table('meta').put({ key: 'profileName', value: 'Ana' })

    const after = await db.table('meta').get('profileName')
    expect(after?.value).toBe('Ana')
    expect(after?.updatedAt).toBe(before?.updatedAt)
  })

  it('durante una restauración conserva el updatedAt provisto y no re-estampa ediciones', async () => {
    await db.open()
    await db.transaction('rw', [db.meta, db.activeProgram], async (tx) => {
      markRestoreTransaction(tx)
      await db.table('meta').add({ key: 'profileName', value: 'Ana', updatedAt: OLD })
      await db.table('activeProgram').add({
        id: 1,
        routineId: 1,
        startDate: '2026-01-01',
        weekdays: [1],
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: OLD,
      })
    })
    expect((await db.table('meta').get('profileName'))?.updatedAt).toBe(OLD)
    expect((await db.table('activeProgram').get(1))?.updatedAt).toBe(OLD)

    await db.transaction('rw', [db.meta, db.activeProgram], async (tx) => {
      markRestoreTransaction(tx)
      await db.table('meta').put({ key: 'profileName', value: 'Restaurado', updatedAt: OLD })
      await db.table('activeProgram').update(1, { deloadActive: true, updatedAt: OLD })
    })
    expect(await db.table('meta').get('profileName')).toMatchObject({
      value: 'Restaurado',
      updatedAt: OLD,
    })
    expect(await db.table('activeProgram').get(1)).toMatchObject({
      deloadActive: true,
      updatedAt: OLD,
    })
  })

  it('el repo de periodización activa por el puntero y mantiene un solo isActive', async () => {
    await db.open()
    await db.table('periodizationPlans').bulkAdd([
      {
        id: 1,
        uid: 'plan-1',
        name: 'Uno',
        startDate: '2026-01-01',
        mesocycles: [],
        isActive: false,
        createdAt: OLD,
        updatedAt: OLD,
      },
      {
        id: 2,
        uid: 'plan-2',
        name: 'Dos',
        startDate: '2026-02-01',
        mesocycles: [],
        isActive: true,
        createdAt: OLD,
        updatedAt: OLD,
      },
    ])

    const beforePlans = (await db.table('periodizationPlans').toArray()) as Row[]
    await periodizationRepo.setActive(1)
    const plans = (await db.table('periodizationPlans').toArray()) as Row[]
    // Activar solo escribe el puntero: los flags y updatedAt almacenados no se tocan.
    expect(plans.map((plan) => [plan.uid, plan.isActive])).toEqual([
      ['plan-1', false],
      ['plan-2', true],
    ])
    expect(plans.map((plan) => plan.updatedAt)).toEqual(beforePlans.map((plan) => plan.updatedAt))
    expect((await db.table('meta').get(ACTIVE_POINTER))?.value).toBe('plan-1')
    expect((await db.table('meta').get(ACTIVE_POINTER))?.updatedAt).toBeTruthy()
    expect((await periodizationRepo.getAll()).filter((plan) => plan.isActive).map((plan) => plan.id)).toEqual([1])
    expect((await periodizationRepo.getActive())?.id).toBe(1)
  })
})
