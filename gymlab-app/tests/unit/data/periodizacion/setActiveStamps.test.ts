// Propósito: `periodizationRepo.setActive` solo escribe el puntero `periodization.activeUid`; no reescribe `isActive` ni mueve `updatedAt` de los planes, que se derivan en lectura (C8).
// Cubre: F150 U2 (S4, C8) · Ejecutar: npx vitest run tests/unit/data/periodizacion/setActiveStamps.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { periodizationRepo } from '@/data/repositories/dexie/periodizationRepo'
import { markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { PERIODIZATION_ACTIVE_UID_META_KEY } from '@/domain/metaKeys'
import type { PeriodizationPlanRow } from '@/domain/types'

const OLD = '2026-01-01T00:00:00.000Z'
const STARTED_AT = Date.now()

const isRecent = (value: unknown): boolean => {
  const time = Date.parse(value as string)
  return time >= STARTED_AT && time <= Date.now()
}

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}
beforeEach(reset)
afterEach(reset)

const makePlan = (id: number, uid: string, isActive: boolean): PeriodizationPlanRow => ({
  id,
  uid,
  name: uid,
  startDate: '2026-01-01',
  mesocycles: [],
  isActive,
  createdAt: OLD,
  updatedAt: OLD,
})

describe('setActive sin reescribir planes', () => {
  it('deja intactos isActive y updatedAt de todos los planes y solo mueve el puntero', async () => {
    await db.open()
    await db.transaction('rw', [db.periodizationPlans, db.meta], async (tx) => {
      markRestoreTransaction(tx)
      await db.periodizationPlans.bulkAdd([makePlan(1, 'plan-1', true), makePlan(2, 'plan-2', false)])
      await db.meta.add({
        key: PERIODIZATION_ACTIVE_UID_META_KEY,
        value: 'plan-1',
        updatedAt: OLD,
      })
    })

    await periodizationRepo.setActive(2)

    const stored = (await db.periodizationPlans.orderBy('id').toArray()) as PeriodizationPlanRow[]
    expect(stored.map((plan) => [plan.uid, plan.isActive, plan.updatedAt])).toEqual([
      ['plan-1', true, OLD],
      ['plan-2', false, OLD],
    ])
    const pointer = await db.meta.get(PERIODIZATION_ACTIVE_UID_META_KEY)
    expect(pointer?.value).toBe('plan-2')
    expect(isRecent(pointer?.updatedAt)).toBe(true)

    const derived = await periodizationRepo.getAll()
    expect(derived.filter((plan) => plan.isActive).map((plan) => plan.uid)).toEqual(['plan-2'])
    expect((await periodizationRepo.getActive())?.uid).toBe('plan-2')
  })

  it('con flags viejos sin puntero, activar crea el puntero sin tocar los planes', async () => {
    await db.open()
    await db.transaction('rw', db.periodizationPlans, async (tx) => {
      markRestoreTransaction(tx)
      await db.periodizationPlans.bulkAdd([makePlan(1, 'plan-1', true), makePlan(2, 'plan-2', false)])
    })

    await periodizationRepo.setActive(2)

    const stored = (await db.periodizationPlans.orderBy('id').toArray()) as PeriodizationPlanRow[]
    expect(stored.map((plan) => [plan.uid, plan.isActive, plan.updatedAt])).toEqual([
      ['plan-1', true, OLD],
      ['plan-2', false, OLD],
    ])
    expect((await db.meta.get(PERIODIZATION_ACTIVE_UID_META_KEY))?.value).toBe('plan-2')
    expect((await periodizationRepo.getAll()).filter((plan) => plan.isActive).map((plan) => plan.uid)).toEqual([
      'plan-2',
    ])
  })
})
