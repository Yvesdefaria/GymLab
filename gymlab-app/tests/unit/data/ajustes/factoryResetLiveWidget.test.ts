// Propósito: Reset de fábrica (F135.5, S7): el widget en vivo borra sus datos y queda apagado.
// Cubre: F135.5
// Reset de fábrica (F135.5, S7): el widget en vivo borra sus datos y queda apagado.
// El reset llama una vez al puente nativo y el paso es best-effort: un rechazo no
// aborta el resto del wipe.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Los stores persisten al cargar el módulo: en node hace falta un localStorage en
// memoria antes de importar factoryReset.ts (patrón factoryReset.test.ts).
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

// Puente nativo controlable (mismo patrón que factoryReset.test.ts con el backend
// de notificaciones): el reset debe llamar a clearLiveStepsData una sola vez.
const bridge = vi.hoisted(() => ({
  clearLiveStepsData: vi.fn(),
}))
vi.mock('@/data/liveStepsBridge', () => bridge)

import type { FactoryResetDeps } from '@/data/maintenance/reset'

const { performFactoryReset } = await import('@/data/maintenance/reset')

const makeHarness = () => {
  const events: string[] = []
  const cleared: string[] = []
  let inTransaction = false
  const tables = ['workouts', 'dailySteps'].map((name) => ({
    name,
    clear: async () => {
      if (!inTransaction) events.push(`clear-outside-transaction:${name}`)
      cleared.push(name)
    },
  }))
  const deps: FactoryResetDeps = {
    cancelNotifications: async (ids) => {
      events.push(`notifications:${ids.join(',')}`)
    },
    resetStores: () => events.push('stores'),
    transaction: async (scope) => {
      events.push('transaction:begin')
      inTransaction = true
      try {
        await scope()
      } finally {
        inTransaction = false
      }
      events.push('transaction:end')
    },
    getTables: () => tables,
    deleteBackups: async () => {
      events.push('backups')
    },
    clearStorage: () => events.push('storage'),
    reload: () => events.push('reload'),
  }
  return { deps, events, cleared }
}

const RESET_EVENTS = [
  'notifications:9601,9602,9603,9604',
  'widget',
  'transaction:begin',
  'transaction:end',
  'backups',
  'stores',
  'storage',
  'reload',
]

describe('performFactoryReset — widget en vivo (F135.5, S7)', () => {
  beforeEach(() => {
    memory.clear()
    bridge.clearLiveStepsData.mockReset()
    bridge.clearLiveStepsData.mockResolvedValue({
      available: true,
      enabled: false,
      permission: true,
      sensor: true,
      running: false,
      error: null,
    })
  })

  it('borra los datos del widget en vivo una sola vez durante el reset', async () => {
    const h = makeHarness()
    bridge.clearLiveStepsData.mockImplementationOnce(async () => {
      h.events.push('widget')
      return {
        available: true,
        enabled: false,
        permission: true,
        sensor: true,
        running: false,
        error: null,
      }
    })

    await performFactoryReset(h.deps)

    expect(bridge.clearLiveStepsData).toHaveBeenCalledTimes(1)
    expect(h.events).toEqual(RESET_EVENTS)
    expect(h.cleared).toEqual(['workouts', 'dailySteps'])
  })

  it('si borrar los datos del widget falla, el resto del reset sigue igual', async () => {
    bridge.clearLiveStepsData.mockRejectedValueOnce(new Error('sin plugin'))
    const h = makeHarness()

    await expect(performFactoryReset(h.deps)).resolves.toBeUndefined()

    expect(bridge.clearLiveStepsData).toHaveBeenCalledTimes(1)
    expect(h.events).toEqual([
      'notifications:9601,9602,9603,9604',
      'transaction:begin',
      'transaction:end',
      'backups',
      'stores',
      'storage',
      'reload',
    ])
    expect(h.cleared).toEqual(['workouts', 'dailySteps'])
  })
})
