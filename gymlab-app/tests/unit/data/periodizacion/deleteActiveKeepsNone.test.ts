// Propósito: C8 — al borrar el plan activo o desactivarlo, el puntero explícito a ninguno impide que el fallback legacy reactive un plan viejo; crear un plan activo apunta solo al nuevo y guarda la fila inactiva.
// Cubre: F150 U2 (S4, C8) · Ejecutar: npx vitest run tests/unit/data/periodizacion/deleteActiveKeepsNone.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { periodizationRepo } from '@/data/repositories/dexie/periodizationRepo'
import { PERIODIZATION_ACTIVE_UID_META_KEY } from '@/domain/metaKeys'
import type { PeriodizationPlanRow } from '@/domain/types'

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

const draft = (name: string) => ({
  name,
  startDate: '2026-01-01',
  mesocycles: [],
  isActive: true,
})

const activeIds = async (): Promise<number[]> =>
  (await periodizationRepo.getAll()).filter((plan) => plan.isActive).map((plan) => plan.id)

describe('C8 · borrar/desactivar el plan activo deja ninguno activo', () => {
  it('crear A/B, activar y borrar A deja sin activo aunque B conserve su flag viejo', async () => {
    await db.open()
    const a = await periodizationRepo.create(draft('A'))
    await periodizationRepo.setActive(a)
    const b = await periodizationRepo.create(draft('B'))
    await periodizationRepo.setActive(b)
    await periodizationRepo.setActive(a)

    const stored = (await db.periodizationPlans.orderBy('id').toArray()) as PeriodizationPlanRow[]
    expect(stored.map((plan) => plan.isActive)).toEqual([false, false])
    expect(await activeIds()).toEqual([a])

    await periodizationRepo.delete(a)

    expect(await activeIds()).toEqual([])
    expect(await periodizationRepo.getActive()).toBeUndefined()
    const pointer = await db.meta.get(PERIODIZATION_ACTIVE_UID_META_KEY)
    expect(pointer).toBeDefined()
    expect(pointer?.value).toBeNull()
    expect(isRecent(pointer?.updatedAt)).toBe(true)
  })

  it('desactivar el plan activo escribe el puntero a ninguno', async () => {
    await db.open()
    const a = await periodizationRepo.create(draft('A'))
    expect(await activeIds()).toEqual([a])

    await periodizationRepo.update(a, { isActive: false })

    expect(await activeIds()).toEqual([])
    expect(await periodizationRepo.getActive()).toBeUndefined()
    const pointer = await db.meta.get(PERIODIZATION_ACTIVE_UID_META_KEY)
    expect(pointer).toBeDefined()
    expect(pointer?.value).toBeNull()
    expect(isRecent(pointer?.updatedAt)).toBe(true)
  })
})
