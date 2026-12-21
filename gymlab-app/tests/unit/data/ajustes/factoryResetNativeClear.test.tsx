// @vitest-environment jsdom
// Propósito: El reset de fábrica espera al puente nativo y la ayuda de batería reconoce solo marcas compatibles.
// Cubre: F135 S7
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@/i18n'
const memory = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k), clear: () => memory.clear() })
const bridge = vi.hoisted(() => ({ clearLiveStepsData: vi.fn() }))
vi.mock('@/data/liveStepsBridge', () => bridge)
const { performFactoryReset } = await import('@/data/maintenance/reset')
describe('F135 S7 reset', () => {
  it('does not wipe/reload before the native clear resolves', async () => {
    let done!: () => void
    bridge.clearLiveStepsData.mockReturnValue(new Promise<void>((r) => { done = r }))
    const events: string[] = []
    const p = performFactoryReset({ cancelNotifications: async () => { events.push('notif') }, resetStores: () => {}, transaction: async (s: () => Promise<void>) => { events.push('tx'); await s() }, getTables: () => [], deleteBackups: async () => {}, clearStorage: () => {}, reload: () => { events.push('reload') } })
    await Promise.resolve(); expect(events).toEqual(['notif']); done(); await p; expect(events.at(-1)).toBe('reload')
  })
})
describe('F135 S7 battery matching', () => {
  it('trims/lowercases and excludes OnePlus', async () => {
    const { needsBatteryHelp } = await import('@/data/appSettings')
    expect(needsBatteryHelp(' realme ')).toBe(true); expect(needsBatteryHelp('OPPO')).toBe(true)
    expect(needsBatteryHelp('Xiaomi')).toBe(true); expect(needsBatteryHelp('OnePlus')).toBe(false)
  })
})
afterEach(cleanup)
