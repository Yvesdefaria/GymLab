// @vitest-environment jsdom
// Propósito: Ajustes → Discos: el toggle habilita el modo discos y los pares persisten.
// Cubre: F155.6
// F155.6 — Ajustes → Discos: el toggle habilita el modo discos y los pares persisten.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@/i18n'
import { PlatesSection } from '@/components/settings/PlatesSection'

const state = vi.hoisted(() => ({
  settings: { units: 'kg' } as Record<string, unknown>,
  update: vi.fn(),
}))

vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({ settings: state.settings, update: state.update, loaded: true }),
  useSetting: (key: string) => state.settings[key],
  useUpdateSettings: () => state.update,
}))

afterEach(() => {
  cleanup()
  state.settings = { units: 'kg' }
  state.update.mockClear()
})

describe('PlatesSection (F155.6)', () => {
  it('sin inventario el toggle arranca apagado y lo activa con un objeto vacío', () => {
    render(<PlatesSection />)
    const toggle = screen.getByRole('switch', { name: 'Inventario de discos' })
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(screen.queryByText('Discos de 20 kg')).toBeNull()
    fireEvent.click(toggle)
    expect(state.update).toHaveBeenCalledWith({ plateInventory: {} })
  })

  it('con inventario muestra las medidas y guarda los pares editados', () => {
    state.settings = { units: 'kg', plateInventory: { '20': 3 } }
    render(<PlatesSection />)
    expect(screen.getByRole('switch', { name: 'Inventario de discos' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Discos de 20 kg')).toBeTruthy()
    const input = screen.getByLabelText('Discos de 20 kg')
    fireEvent.change(input, { target: { value: '4' } })
    expect(state.update).toHaveBeenCalledWith({ plateInventory: { '20': 4 } })
  })
})
