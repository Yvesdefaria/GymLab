// @vitest-environment jsdom
// Propósito: Línea de discos inline (F155.4/F155.6): set estándar, faltante en kg y con inventario.
// Cubre: F155.4/F155.6
// Línea de discos inline (F155.4/F155.6): set estándar, faltante en kg y con inventario.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@/i18n'
import { PlateLine } from '@/components/workout/PlateLine'

const state = vi.hoisted(() => ({
  units: 'kg' as 'kg' | 'lb',
  inventory: undefined as Record<string, number> | undefined,
  inventoryLb: undefined as Record<string, number> | undefined,
}))

vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({
    settings: {
      units: state.units,
      plateInventory: state.inventory,
      plateInventoryLb: state.inventoryLb,
    },
    update: vi.fn(),
    loaded: true,
  }),
}))

afterEach(() => {
  cleanup()
  state.units = 'kg'
  state.inventory = undefined
  state.inventoryLb = undefined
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

  it('en libras usa barra de 45 lb y discos de libras', () => {
    state.units = 'lb'
    render(<PlateLine weightKg={135 / 2.20462} units="lb" />)
    expect(screen.getByText('Por lado')).toBeTruthy()
    expect(screen.getByText('45')).toBeTruthy()
    expect(screen.queryByText(/faltan/)).toBeNull()
  })

  it('en libras informa el faltante del inventario lb con unidad lb', () => {
    state.units = 'lb'
    state.inventoryLb = { '45': 0 }
    render(<PlateLine weightKg={135 / 2.20462} units="lb" />)
    expect(screen.getByText('faltan 1×45 lb por lado')).toBeTruthy()
    expect(screen.queryByText(/faltan 1×45 kg/)).toBeNull()
  })
})
