// Propósito: La migración v25 resuelve el puntero `periodization.activeUid` en todas las formas legacy (P1–P5 y P8): crea, respeta, normaliza flags sin sellar y elimina punteros colgantes cuando no hay plan activo.
// Cubre: F150 U2 (S4, C8) · Ejecutar: npx vitest run tests/unit/data/migraciones/v25.legacyPointer.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { PERIODIZATION_ACTIVE_UID_META_KEY } from '@/domain/metaKeys'
import { storesForVersion } from '../../../helpers/migraciones/historicalSchemas'
import type { Row } from '../../../helpers/migraciones/historicalFixtures'

const DB_NAME = 'GymLabDB'
const BACKUP_NAME = 'GymLabBackup'
const OLD = '2026-01-01T00:00:00.000Z'
const NEW = '2026-02-01T00:00:00.000Z'

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await Dexie.delete(BACKUP_NAME)
}

const plan = (id: number, uid: string, isActive: boolean, updatedAt = OLD): Row => ({
  id,
  uid,
  name: uid,
  startDate: '2026-01-01',
  mesocycles: [],
  isActive,
  createdAt: OLD,
  updatedAt,
})

const seedV24 = async (tables: { meta?: Row[]; periodizationPlans?: Row[] }): Promise<void> => {
  const legacy = new Dexie(DB_NAME)
  legacy.version(24).stores(storesForVersion(24))
  await legacy.open()
  for (const [table, rows] of Object.entries(tables)) {
    if (rows.length > 0) await legacy.table(table).bulkAdd(rows)
  }
  legacy.close()
}

const pointerRow = async (): Promise<Row | undefined> =>
  (await db.table('meta').get(PERIODIZATION_ACTIVE_UID_META_KEY)) as Row | undefined

const storedPlans = async (): Promise<Row[]> =>
  (await db.table('periodizationPlans').toArray()) as Row[]

beforeEach(reset)
afterEach(reset)

describe('v25 · migración del puntero legacy de periodización', () => {
  it('P1: sin puntero y un plan activo crea el puntero al activo y normaliza flags', async () => {
    await seedV24({
      meta: [{ key: 'theme', value: 'dark' }],
      periodizationPlans: [plan(1, 'p1', true), plan(2, 'p2', false, NEW)],
    })
    await db.open()

    const pointer = await pointerRow()
    expect(pointer?.value).toBe('p1')
    expect(typeof pointer?.updatedAt).toBe('string')
    const plans = await storedPlans()
    expect(plans.map((row) => [row.uid, row.isActive])).toEqual([
      ['p1', true],
      ['p2', false],
    ])
    expect((await db.table('meta').get('theme'))?.value).toBe('dark')
  })

  it('P2: el puntero existente manda sobre flags heredados y conserva su updatedAt', async () => {
    await seedV24({
      meta: [{ key: PERIODIZATION_ACTIVE_UID_META_KEY, value: 'p2', updatedAt: OLD }],
      periodizationPlans: [plan(1, 'p1', true), plan(2, 'p2', false)],
    })
    await db.open()

    const pointer = await pointerRow()
    expect(pointer?.value).toBe('p2')
    expect(pointer?.updatedAt).toBe(OLD)
    const plans = await storedPlans()
    expect(plans.map((row) => [row.uid, row.isActive])).toEqual([
      ['p1', false],
      ['p2', true],
    ])
    // Normalizar flags en la migración no sella updatedAt de los planes.
    expect(plans.every((row) => row.updatedAt === OLD)).toBe(true)
  })

  it('P3: puntero válido con todos los flags en false activa solo el plan apuntado', async () => {
    await seedV24({
      meta: [{ key: PERIODIZATION_ACTIVE_UID_META_KEY, value: 'p1', updatedAt: OLD }],
      periodizationPlans: [plan(1, 'p1', false), plan(2, 'p2', false)],
    })
    await db.open()

    expect((await pointerRow())?.value).toBe('p1')
    const plans = await storedPlans()
    expect(plans.map((row) => [row.uid, row.isActive])).toEqual([
      ['p1', true],
      ['p2', false],
    ])
  })

  it('P4: puntero colgante sin ningún plan activo se elimina', async () => {
    await seedV24({
      meta: [{ key: PERIODIZATION_ACTIVE_UID_META_KEY, value: 'borrado', updatedAt: OLD }],
      periodizationPlans: [plan(1, 'p1', false), plan(2, 'p2', false)],
    })
    await db.open()

    expect(await pointerRow()).toBeUndefined()
    const plans = await storedPlans()
    expect(plans.every((row) => row.isActive === false)).toBe(true)
  })

  it('P5: puntero colgante con planes activos cae al activo más reciente', async () => {
    await seedV24({
      meta: [{ key: PERIODIZATION_ACTIVE_UID_META_KEY, value: 'borrado', updatedAt: OLD }],
      periodizationPlans: [plan(1, 'p1', true, OLD), plan(2, 'p2', true, NEW)],
    })
    await db.open()

    const pointer = await pointerRow()
    expect(pointer?.value).toBe('p2')
    expect(typeof pointer?.updatedAt).toBe('string')
    const plans = await storedPlans()
    expect(plans.map((row) => [row.uid, row.isActive])).toEqual([
      ['p1', false],
      ['p2', true],
    ])
  })

  it('P8: puntero colgante sin filas de planes también se elimina', async () => {
    await seedV24({
      meta: [
        { key: PERIODIZATION_ACTIVE_UID_META_KEY, value: 'borrado', updatedAt: OLD },
        { key: 'theme', value: 'dark' },
      ],
    })
    await db.open()

    expect(await pointerRow()).toBeUndefined()
    expect((await db.table('meta').get('theme'))?.value).toBe('dark')
  })
})
