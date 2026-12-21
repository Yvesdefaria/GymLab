// @vitest-environment jsdom
// Propósito: cambiar la meta de pasos desde la app re-dispara el push del widget con la meta nueva.
// Cubre: Fase 160 T3 (S2)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'

const { getPlatformSpy, updateSpy, addListenerSpy } = vi.hoisted(() => ({
  getPlatformSpy: vi.fn(() => 'android'),
  updateSpy: vi.fn(async (_snapshot: unknown) => undefined),
  addListenerSpy: vi.fn(async (_cb: unknown) => ({ remove: async () => undefined })),
}))

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({ update: updateSpy }),
}))
vi.mock('@/platform', () => ({
  capabilities: () => ({
    widget: getPlatformSpy() === 'android',
    widgetDeepLink: getPlatformSpy() === 'android',
  }),
  platformName: () => getPlatformSpy(),
  isNative: () => getPlatformSpy() !== 'web',
  onAppStateChange: (cb: unknown) => addListenerSpy(cb),
}))

const DB_NAME = 'WidgetGoalPushTest'
let testDb: Dexie

// El repo de pasos lee la meta real de una Dexie mínima para que useLiveQuery
// observe el cambio de meta igual que en la app (setGoal → tabla meta).
vi.mock('@/data/repositories/facades/steps', () => ({
  stepRepo: {
    getByDate: async () => undefined,
    getGoal: async () => {
      const row = (await testDb.table('meta').get('stepsGoal')) as { value?: string } | undefined
      const stored = Number(row?.value)
      return stored > 0 ? stored : 7000
    },
    getStrideLengthCm: async () => 70,
  },
}))

const { useWidgetSyncHost } = await import('@/hooks/useWidgetSyncHost')
const { toLocalDateStr } = await import('@/domain/dates')

const setStoredGoal = (goal: number) =>
  testDb.table('meta').put({ key: 'stepsGoal', value: JSON.stringify(goal) })

beforeEach(async () => {
  updateSpy.mockClear()
  addListenerSpy.mockClear()
  getPlatformSpy.mockReturnValue('android')
  await Dexie.delete(DB_NAME)
  testDb = new Dexie(DB_NAME)
  testDb.version(1).stores({ meta: 'key' })
  await testDb.open()
  await setStoredGoal(5_000)
})

afterEach(async () => {
  cleanup()
  testDb.close()
  await Dexie.delete(DB_NAME)
})

describe('useWidgetSyncHost — cambio de meta (Fase 160 T3 S2)', () => {
  it('al cambiar la meta en la app empuja el snapshot con la meta nueva', async () => {
    renderHook(() => useWidgetSyncHost())

    await vi.waitFor(
      () => {
        expect(updateSpy).toHaveBeenCalledWith({
          steps: 0,
          goal: 5_000,
          date: toLocalDateStr(),
          strideCm: 70,
        })
      },
      { timeout: 5_000, interval: 25 },
    )

    updateSpy.mockClear()
    await setStoredGoal(9_000)

    await vi.waitFor(
      () => {
        expect(updateSpy).toHaveBeenCalledWith({
          steps: 0,
          goal: 9_000,
          date: toLocalDateStr(),
          strideCm: 70,
        })
      },
      { timeout: 5_000, interval: 25 },
    )
  })
})
