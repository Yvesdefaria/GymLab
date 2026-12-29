// @vitest-environment jsdom
// Propósito: Calculadora de discos (S1): en kg conserva barra/set/labels; en lb usa barra 45 y discos 45/35/25/10/5/2.5, inventario lb independiente y el input no deriva.
// Cubre: Fase 160 T5 (S1) · Ejecutar: npm test -- plateCalculatorUnits
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Units } from '@/domain/settings'
import { parseWeightToKg } from '@/domain/settings'
import '@/i18n'
import { i18n } from '@/i18n'

const state = vi.hoisted(() => ({
  units: 'kg' as Units,
  plateInventory: undefined as Record<string, number> | undefined,
  plateInventoryLb: undefined as Record<string, number> | undefined,
}))

vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({
    settings: {
      units: state.units,
      plateInventory: state.plateInventory,
      plateInventoryLb: state.plateInventoryLb,
    },
    update: vi.fn(),
    loaded: true,
  }),
}))
vi.mock('@/hooks/useOverlayDismiss', () => ({ useOverlayDismiss: () => {} }))

import { PlateCalculatorModal } from '@/components/workout/PlateCalculatorModal'

beforeEach(async () => {
  await i18n.changeLanguage('es')
  state.units = 'kg'
  state.plateInventory = undefined
  state.plateInventoryLb = undefined
})

afterEach(() => cleanup())

describe('PlateCalculatorModal', () => {
  it('en kg conserva barra de 20 kg, discos y total', () => {
    render(<PlateCalculatorModal onClose={() => {}} />)
    const input = screen.getByLabelText('Peso objetivo (kg)')
    fireEvent.change(input, { target: { value: '60' } })
    const text = document.body.textContent ?? ''
    expect(text).toContain('20.0 kg')
    expect(text).toContain('60.0 kg')
    expect(text).toContain('20kg ×1')
  })

  it('en lb usa barra 45 lb, discos de libras y el input no deriva', () => {
    state.units = 'lb'
    render(<PlateCalculatorModal onClose={() => {}} />)
    const input = screen.getByLabelText('Peso objetivo (lb)') as HTMLInputElement
    fireEvent.change(input, { target: { value: '135' } })
    fireEvent.blur(input)
    expect(input.value).toBe('135')
    const text = document.body.textContent ?? ''
    expect(text).toContain('45.0 lb')
    expect(text).toContain('135.0 lb')
    expect(text).toContain('45lb ×1')
    expect(text).not.toContain('20.0 kg')
  })

  it('en lb lee el inventario de libras y no el de kg', () => {
    state.units = 'lb'
    state.plateInventory = { '45': 0 }
    state.plateInventoryLb = { '45': 1 }
    render(<PlateCalculatorModal onClose={() => {}} />)
    const input = screen.getByLabelText('Peso objetivo (lb)')
    fireEvent.change(input, { target: { value: '135' } })
    const text = document.body.textContent ?? ''
    expect(text).toContain('135.0 lb')
    expect(text).not.toContain('Faltan')
  })

  it('en lb muestra el faltante en lb', () => {
    state.units = 'lb'
    state.plateInventoryLb = { '45': 0 }
    render(<PlateCalculatorModal onClose={() => {}} />)
    fireEvent.change(screen.getByLabelText('Peso objetivo (lb)'), { target: { value: '135' } })
    expect(document.body.textContent).toContain('1×45 lb por lado')
  })

  it('con initialKg en lb mantiene el valor inicial convertido', () => {
    state.units = 'lb'
    render(<PlateCalculatorModal initialKg={parseWeightToKg(100, 'lb')} onClose={() => {}} />)
    const input = screen.getByLabelText('Peso objetivo (lb)') as HTMLInputElement
    expect(input.value).toBe('100')
    expect(document.body.textContent).toContain('25 + 2.5')
  })
})
