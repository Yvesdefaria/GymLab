// Propósito: Si el chunk que desvincula el pulso en vivo no se puede importar durante el reset de fábrica, el wipe continúa y llega al reload.
// Cubre: Fase 161 T8b (revisión de arranque) · Ejecutar: npx vitest run tests/unit/data/ajustes/factoryResetHeartRateChunkFail.test.ts
import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
})

vi.mock('@/data/liveHeartRateBridge', () => {
  throw new Error('chunk de bluetooth inaccesible')
})

const { performFactoryReset } = await import('@/data/maintenance/reset')

describe('performFactoryReset con chunk de pulso caído', () => {
  it('no rompe el reset ni impide el reload', async () => {
    const events: string[] = []
    await performFactoryReset({
      cancelNotifications: async () => {
        events.push('notifications')
      },
      resetStores: () => events.push('stores'),
      transaction: async (scope) => {
        events.push('transaction')
        await scope()
      },
      getTables: () => [],
      deleteBackups: async () => {
        events.push('backups')
      },
      clearStorage: () => events.push('storage'),
      reload: () => events.push('reload'),
    })
    expect(events.at(-1)).toBe('reload')
    expect(events).toContain('transaction')
  })
})
