// @vitest-environment jsdom
// Propósito: Línea de discos inline (F155.4/F155.6): set estándar, faltante en kg y con inventario.
// Cubre: F155.4/F155.6
// Línea de discos inline (F155.4/F155.6): set estándar, faltante en kg y con inventario.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@/i18n'
import { PlateLine } from '@/components/workout/PlateLine'

const state = vi.hoisted(() => ({
  inventory: undefined as Record<string, number> | undefined,
}))

vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({
    settings: { units: 'kg', plateInventory: state.inventory },
    update: vi.fn(),
    loaded: true,
  }),
}))

afterEach(() => {
  cleanup()
  state.inventory = undefined
})

describe('PlateLine', () => {
  it('muestra los discos por lado, el faltante y los estados borde', () => {
    const { rerender } = render(<PlateLine weightKg={60} units="kg" />)
    expect(screen.getByText('Por lado')).toBeTruthy()
    expect(screen.getByText('20')).toBeTruthy()
    expect(screen.queryByText(/faltan/)).toBeNull()

    rerender(<PlateLine weightKg={62.5} units="kg" />)
    expect(screen.getByText('1.25')).toBeTruthy()

    rerender(<PlateLine weightKg={61} units="kg" />)
    expect(screen.getByText('faltan 1 kg')).toBeTruthy()

    rerender(<PlateLine weightKg={20} units="kg" />)
    expect(screen.getByText('Solo barra')).toBeTruthy()

    rerender(<PlateLine weightKg={10} units="kg" />)
    expect(screen.getByText('Peso menor que la barra')).toBeTruthy()
  })

  it('con inventario insuficiente dice qué discos faltan por lado', () => {
    state.inventory = { '20': 1 }
    render(<PlateLine weightKg={100} units="kg" />)
    expect(screen.getByText('faltan 1×20 kg por lado')).toBeTruthy()
    expect(screen.queryByText(/faltan 40 kg/)).toBeNull()
  })

  it('con inventario suficiente no muestra faltante', () => {
    state.inventory = { '20': 2 }
    render(<PlateLine weightKg={100} units="kg" />)
    expect(screen.queryByText(/faltan/)).toBeNull()
  })
})
