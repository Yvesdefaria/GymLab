// Propósito: Reset de fábrica (F161 T8b): también desvincula el dispositivo de pulso en vivo a través del puente y un fallo del puente nunca aborta el wipe.
// Cubre: Fase 161 T8b (S10) · Ejecutar: npx vitest run tests/unit/data/ajustes/factoryResetHeartRate.test.ts
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value)
  },
  removeItem: (key: string) => {
    memory.delete(key)
  },
  clear: () => {
    memory.clear()
  },
})

const bridge = vi.hoisted(() => ({
  clearLiveHeartRatePairing: vi.fn(),
}))
vi.mock('@/data/liveHeartRateBridge', () => bridge)

import type { FactoryResetDeps } from '@/data/maintenance/reset'

const { performFactoryReset } = await import('@/data/maintenance/reset')

const makeHarness = () => {
  const events: string[] = []
  const deps: FactoryResetDeps = {
    cancelNotifications: async (ids) => {
      events.push(`notifications:${ids.join(',')}`)
    },
    resetStores: () => events.push('stores'),
    transaction: async (scope) => {
      events.push('transaction:begin')
      await scope()
      events.push('transaction:end')
    },
    getTables: () => [],
    deleteBackups: async () => {
      events.push('backups')
    },
    clearStorage: () => events.push('storage'),
    reload: () => events.push('reload'),
  }
  return { deps, events }
}

beforeEach(() => {
  memory.clear()
  bridge.clearLiveHeartRatePairing.mockReset()
  bridge.clearLiveHeartRatePairing.mockResolvedValue(undefined)
})

describe('performFactoryReset — desvincular pulso en vivo', () => {
  it('desvincula una vez antes de la transacción', async () => {
    bridge.clearLiveHeartRatePairing.mockImplementationOnce(async () => undefined)
    const h = makeHarness()
    await performFactoryReset(h.deps)
    expect(bridge.clearLiveHeartRatePairing).toHaveBeenCalledTimes(1)
    expect(h.events).toEqual([
      'notifications:9601,9602,9603,9604',
      'transaction:begin',
      'transaction:end',
      'backups',
      'stores',
      'storage',
      'reload',
    ])
  })

  it('si el puente falla, el reset sigue igual', async () => {
    bridge.clearLiveHeartRatePairing.mockRejectedValueOnce(new Error('sin plugin'))
    const h = makeHarness()
    await expect(performFactoryReset(h.deps)).resolves.toBeUndefined()
    expect(bridge.clearLiveHeartRatePairing).toHaveBeenCalledTimes(1)
    expect(h.events.at(-1)).toBe('reload')
    expect(h.events).toContain('transaction:begin')
  })
})
