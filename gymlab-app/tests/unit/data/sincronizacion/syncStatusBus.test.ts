// Propósito: F150 U7 (S10, S8) — un pedido de sincronización inmediata («Subiendo tus datos» al reanudar) hecho antes de que el programador registre su controlador no se pierde: se ejecuta una sola vez en cuanto el controlador existe; con controlador activo corre en el acto y no se repite al re-registrar.
// Cubre: F150 U7 (S10, S8) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/syncStatusBus.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getSyncControllerSnapshot,
  requestSyncNow,
  setSyncController,
  type SyncController,
} from '@/data/sync/statusBus'

const controller = (): SyncController => ({
  running: false,
  manualDeferred: false,
  syncNow: vi.fn<() => void>(),
  retryFailed: vi.fn<() => void>(),
})

beforeEach(() => {
  setSyncController(null)
})
afterEach(() => {
  setSyncController(null)
})

describe('F150 U7 · pedido de sincronización antes de que exista el controlador', () => {
  it('se entrega una sola vez cuando el programador registra su controlador', () => {
    requestSyncNow()
    expect(getSyncControllerSnapshot().available).toBe(false)
    const first = controller()
    setSyncController(first)
    expect(vi.mocked(first.syncNow)).toHaveBeenCalledTimes(1)
    // Re-registrar (p. ej. tras un cambio de sesión del host) no repite el pedido ya consumido.
    const second = controller()
    setSyncController(second)
    expect(vi.mocked(second.syncNow)).not.toHaveBeenCalled()
  })

  it('con controlador activo corre en el acto y no queda pendiente', () => {
    const active = controller()
    setSyncController(active)
    requestSyncNow()
    expect(vi.mocked(active.syncNow)).toHaveBeenCalledTimes(1)
    setSyncController(null)
    const next = controller()
    setSyncController(next)
    expect(vi.mocked(next.syncNow)).not.toHaveBeenCalled()
  })
})
