// @vitest-environment jsdom
// Propósito: Chip de pulso en la cabecera: oculto sin dispositivo, estados conectar/valor/sin señal con target de 44 px, etiqueta accesible, texto de estado cortés que no anuncia cada latido y toque en sin señal reconecta.
// Cubre: Fase 161 T8b (S11) · Ejecutar: npx vitest run tests/unit/pantallas/wearables/LiveHeartRateChip.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { LiveHeartRateSnapshot } from '@/domain/liveHeartRate'

const live = vi.hoisted(() => {
  const initial: LiveHeartRateSnapshot = {
    statusKnown: true,
    supported: true,
    bluetoothOn: true,
    permission: true,
    device: { name: 'HR Watch 4F2A' },
    state: 'connecting',
    active: true,
    bpm: null,
    stale: false,
    lastSampleAt: null,
  }
  let snapshot = initial
  const listeners = new Set<(next: LiveHeartRateSnapshot) => void>()
  const service = {
    getSnapshot: vi.fn(() => snapshot),
    subscribe: vi.fn((listener: (next: LiveHeartRateSnapshot) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }),
    startWorkout: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    stopWorkout: vi.fn(async () => undefined),
    stopTest: vi.fn(async () => undefined),
    reconnect: vi.fn(async () => undefined),
    startTest: vi.fn(async () => undefined),
    pairDevice: vi.fn(async () => ({ result: 'cancelled' as const, device: null })),
    unpairDevice: vi.fn(async () => undefined),
    refreshStatus: vi.fn(async () => ({})),
  }
  return {
    service,
    initial,
    emit(patch: Partial<LiveHeartRateSnapshot>) {
      snapshot = { ...snapshot, ...patch }
      for (const listener of [...listeners]) listener(snapshot)
    },
    reset() {
      snapshot = { ...initial }
    },
  }
})

vi.mock('@/data/liveHeartRateService', () => ({ liveHeartRateService: live.service }))
vi.mock('@/platform', () => ({
  isNative: () => false,
  onAppStateChange: async () => ({ remove: () => undefined }),
}))

const { LiveHeartRateChip } = await import('@/components/wearables/LiveHeartRateChip')

const STARTED_AT = '2026-12-24T10:00:00.000Z'

beforeEach(() => {
  live.reset()
  for (const spy of Object.values(live.service)) spy.mockClear()
})

afterEach(() => {
  cleanup()
})

describe('LiveHeartRateChip', () => {
  it('arranca la sesión al montar y se oculta si no hay dispositivo o soporte', () => {
    live.emit({ device: null })
    const { container } = render(<LiveHeartRateChip startedAt={STARTED_AT} />)
    expect(live.service.startWorkout).toHaveBeenCalledWith(STARTED_AT)
    expect(container.firstChild).toBeNull()
    cleanup()

    live.reset()
    live.emit({ supported: false })
    render(<LiveHeartRateChip startedAt={STARTED_AT} />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('muestra conectar, valor y sin señal con target de 44 px y etiqueta accesible', () => {
    const { rerender } = render(<LiveHeartRateChip startedAt={STARTED_AT} />)
    const connecting = screen.getByRole('button', { name: 'Conectando al reloj' })
    expect(connecting.className).toContain('min-h-11')
    expect(connecting.className).toContain('min-w-11')
    expect(screen.getByRole('status').textContent).toBe('Conectando al reloj.')

    act(() => {
      live.emit({ state: 'connected', bpm: 128 })
    })
    rerender(<LiveHeartRateChip startedAt={STARTED_AT} />)
    const value = screen.getByRole('button', { name: 'Pulso: 128 latidos por minuto' })
    expect(value.textContent).toContain('128')
    expect(value.className).toContain('min-h-11')
    expect(screen.getByRole('status').textContent).toBe('Reloj conectado.')

    // Un latido nuevo repinta el chip pero el texto de estado no anuncia cada beat.
    act(() => {
      live.emit({ bpm: 132 })
    })
    expect(screen.getByRole('button', { name: 'Pulso: 132 latidos por minuto' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Reloj conectado.')

    act(() => {
      live.emit({ state: 'lost', bpm: null, stale: true })
    })
    const noSignal = screen.getByRole('button', { name: 'Sin señal del reloj. Reconectar' })
    expect(noSignal.textContent).toContain('—')
    expect(screen.getByRole('status').textContent).toBe(
      'Sin señal de tu reloj. Toca el corazón para reconectar.',
    )
    fireEvent.click(noSignal)
    expect(live.service.reconnect).toHaveBeenCalledTimes(1)

    // Sin señal manda sobre conectar: a los 10 s se ve «—» aunque el plugin siga reintentando.
    act(() => {
      live.emit({ state: 'connecting', bpm: null, stale: true })
    })
    expect(screen.getByRole('button', { name: 'Sin señal del reloj. Reconectar' })).toBeTruthy()

    // Dispositivo sin 0x180D: texto claro y reintento solo si el usuario toca.
    act(() => {
      live.emit({ state: 'noHeartRate', bpm: null, stale: true })
    })
    const noHeartRate = screen.getByRole('button', { name: 'Este dispositivo no comparte el pulso' })
    expect(noHeartRate.textContent).toContain('—')
    expect(screen.getByRole('status').textContent).toBe('Este dispositivo no comparte el pulso.')
    live.service.reconnect.mockClear()
    fireEvent.click(noHeartRate)
    expect(live.service.reconnect).toHaveBeenCalledTimes(1)
  })

  it('detiene el servicio al desmontar', () => {
    const { unmount } = render(<LiveHeartRateChip startedAt={STARTED_AT} />)
    unmount()
    expect(live.service.stopWorkout).toHaveBeenCalled()
  })
})
