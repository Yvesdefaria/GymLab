// Propósito: El reset de los stores en memoria vive en store/resetStores, no en data/factoryReset ni en app.
// Cubre: F144.4
// F144.4 — el reset de los stores en memoria vive en store/resetStores (Fase 160 T8,
// 07c §7: hooks no importan app), no en data/factoryReset. Caracteriza el orden y el
// best-effort por store.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const spies = vi.hoisted(() => ({
  activeReset: vi.fn(),
  activeClearStorage: vi.fn(),
  equipmentClear: vi.fn(),
  goalReset: vi.fn(),
  draftClear: vi.fn(),
  draftClearStorage: vi.fn(),
  plannerReset: vi.fn(),
  plannerClearStorage: vi.fn(),
}))

vi.mock('@/store/activeWorkoutStore', () => ({
  useActiveWorkoutStore: {
    getState: () => ({ reset: spies.activeReset }),
    persist: { clearStorage: spies.activeClearStorage },
  },
}))
vi.mock('@/store/equipmentStore', () => ({
  useEquipmentStore: { getState: () => ({ clear: spies.equipmentClear }) },
}))
vi.mock('@/store/goalStore', () => ({
  useGoalStore: { getState: () => ({ reset: spies.goalReset }) },
}))
vi.mock('@/store/routineDraftStore', () => ({
  useRoutineDraftStore: {
    getState: () => ({ clearDraft: spies.draftClear }),
    persist: { clearStorage: spies.draftClearStorage },
  },
}))
vi.mock('@/store/plannerStore', () => ({
  usePlannerStore: {
    getState: () => ({ reset: spies.plannerReset }),
    persist: { clearStorage: spies.plannerClearStorage },
  },
}))

import { resetAllStores } from '@/store/resetStores'

const allSpies = [
  spies.activeReset,
  spies.activeClearStorage,
  spies.equipmentClear,
  spies.goalReset,
  spies.draftClear,
  spies.draftClearStorage,
  spies.plannerReset,
  spies.plannerClearStorage,
]

describe('resetAllStores', () => {
  beforeEach(() => {
    for (const spy of allSpies) spy.mockClear()
  })

  it('resetea los 8 call-sites y limpia el persist del entreno activo (112b)', () => {
    resetAllStores()
    for (const spy of allSpies) expect(spy).toHaveBeenCalledTimes(1)
    // El reset del store va ANTES de limpiar el persist (así el write diferido se cancela ya).
    expect(spies.activeReset.mock.invocationCallOrder[0]).toBeLessThan(
      spies.activeClearStorage.mock.invocationCallOrder[0],
    )
  })

  // 112.followups-3/4: un store que lanza no puede impedir los siguientes — con la
  // DB ya wipeada, quedar a mitad de camino es peor que un paso fallido.
  it.each(allSpies.map((spy, i) => ({ name: `store-${i}`, spy })))(
    'es best-effort: si $name lanza, el resto corre (112.followups-3/4)',
    ({ spy }) => {
      spy.mockImplementationOnce(() => {
        throw new Error('store bloqueado')
      })
      expect(() => resetAllStores()).not.toThrow()
      for (const s of allSpies) expect(s).toHaveBeenCalledTimes(1)
    },
  )
})
