// @vitest-environment jsdom
// Propósito: useSessionGuards aísla las guardias de la sesión: beforeunload, wake lock, warmup y back físico con orden LIFO estable.
// Cubre: Fase 160 · T3 (S2, 07c H9) · Ejecutar: npm test
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'

const platformMock = vi.hoisted(() => ({ isNative: vi.fn(() => true) }))
const settingsMock = vi.hoisted(() => ({ useWakeLock: vi.fn() }))
const storeMock = vi.hoisted(() => {
  const state = { warmupSeen: false, markWarmupSeen: vi.fn() }
  const hook = <T,>(selector: (s: typeof state) => T): T => selector(state)
  return { state, hook }
})

vi.mock('@/platform', () => ({ isNative: platformMock.isNative }))
vi.mock('@/hooks/useSettings', () => ({ useWakeLock: settingsMock.useWakeLock }))
vi.mock('@/store/activeWorkoutStore', () => ({
  useActiveWorkoutStore: Object.assign(storeMock.hook, { getState: () => storeMock.state }),
}))

import {
  useSessionGuards,
  type SessionGuardsInput,
} from '@/hooks/activeSession/useSessionGuards'
import { registerBackHandler, resetBackHandlers, runBackHandlers } from '@/lib/backHandlers'

const makeProps = (overrides: Partial<SessionGuardsInput> = {}): SessionGuardsInput => ({
  hasActiveSession: true,
  keepScreenAwake: true,
  confirmLeave: false,
  confirmLeaveSession: true,
  exercisesLength: 1,
  summary: null,
  setConfirmLeave: vi.fn(),
  setShowWarmup: vi.fn(),
  ...overrides,
})

beforeEach(() => {
  resetBackHandlers()
  platformMock.isNative.mockImplementation(() => true)
  settingsMock.useWakeLock.mockClear()
  storeMock.state.warmupSeen = false
  storeMock.state.markWarmupSeen.mockClear()
})

afterEach(() => {
  cleanup()
  resetBackHandlers()
})

describe('useSessionGuards — beforeunload', () => {
  it('avisa antes de cerrar solo con sesión viva y preferencia activa', () => {
    const view = renderHook(({ confirmLeaveSession }) =>
      useSessionGuards(makeProps({ confirmLeaveSession })),
      { initialProps: { confirmLeaveSession: true } },
    )
    const blocked = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(blocked)
    expect(blocked.defaultPrevented).toBe(true)

    view.rerender({ confirmLeaveSession: false })
    const unblocked = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unblocked)
    expect(unblocked.defaultPrevented).toBe(false)

    view.rerender({ confirmLeaveSession: true })
    view.unmount()
    const afterUnmount = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(afterUnmount)
    expect(afterUnmount.defaultPrevented).toBe(false)
  })

  it('no registra el aviso sin sesión viva', () => {
    renderHook(() => useSessionGuards(makeProps({ hasActiveSession: false })))
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('useSessionGuards — wake lock y warmup', () => {
  it('mantiene la pantalla encendida solo con la sesión viva', () => {
    const view = renderHook(
      ({ hasActiveSession }) => useSessionGuards(makeProps({ hasActiveSession })),
      { initialProps: { hasActiveSession: true } },
    )
    expect(settingsMock.useWakeLock).toHaveBeenLastCalledWith(true)
    view.rerender({ hasActiveSession: false })
    expect(settingsMock.useWakeLock).toHaveBeenLastCalledWith(false)
  })

  it('marca el warmup visto y lo muestra una vez al inicio de la sesión', () => {
    const setShowWarmup = vi.fn()
    renderHook(() => useSessionGuards(makeProps({ setShowWarmup })))
    expect(storeMock.state.markWarmupSeen).toHaveBeenCalledTimes(1)
    expect(setShowWarmup).toHaveBeenCalledWith(true)
  })
})

describe('useSessionGuards — back físico (LIFO estable)', () => {
  it('conserva su lugar en la pila y consume el back según el estado', () => {
    const setConfirmLeave = vi.fn()
    const view = renderHook(
      ({ confirmLeave }) => useSessionGuards(makeProps({ confirmLeave, setConfirmLeave })),
      { initialProps: { confirmLeave: false } },
    )

    // Un overlay registrado después gana (LIFO) y el guard de la sesión no se ejecuta.
    const overlay = vi.fn(() => true)
    const unregisterOverlay = registerBackHandler(overlay)
    expect(runBackHandlers()).toBe(true)
    expect(overlay).toHaveBeenCalledTimes(1)
    expect(setConfirmLeave).not.toHaveBeenCalled()
    unregisterOverlay()

    // Sin overlay, el guard consume y abre el sheet de confirmación.
    expect(runBackHandlers()).toBe(true)
    expect(setConfirmLeave).toHaveBeenCalledWith(true)
    expect(setConfirmLeave).toHaveBeenCalledTimes(1)

    // Con el sheet abierto consume sin volver a pedir confirmación.
    view.rerender({ confirmLeave: true })
    expect(runBackHandlers()).toBe(true)
    expect(setConfirmLeave).toHaveBeenCalledTimes(1)

    // Cambiar confirmLeave no re-registra el handler: sigue debajo de un overlay nuevo.
    const top = vi.fn(() => true)
    const unregisterTop = registerBackHandler(top)
    view.rerender({ confirmLeave: false })
    expect(runBackHandlers()).toBe(true)
    expect(top).toHaveBeenCalledTimes(1)
    unregisterTop()
  })

  it('sin preferencia de confirmación el back sigue su curso', () => {
    renderHook(() => useSessionGuards(makeProps({ confirmLeaveSession: false })))
    expect(runBackHandlers()).toBe(false)
    resetBackHandlers()
    renderHook(() => useSessionGuards(makeProps({ hasActiveSession: false })))
    expect(runBackHandlers()).toBe(false)
  })
})
