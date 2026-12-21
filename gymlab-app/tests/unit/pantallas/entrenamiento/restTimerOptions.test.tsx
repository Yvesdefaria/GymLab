// @vitest-environment jsdom
// Propósito: Caracterización de la hoja de opciones del descanso.
// Cubre: F144.8b
// F144.8b2 — caracterización de la hoja de opciones del descanso.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
vi.mock('@/platform', () => ({ isNative: () => false }))
import { RestTimerOptions } from '@/components/workout/RestTimerOptions'

afterEach(cleanup)

const baseProps = {
  isAuto: true,
  restMode: 'auto' as const,
  restSeconds: 90,
  recommendationText: '2–3 min recomendado',
  recommendationReason: 'compuesto',
  restSound: true,
  restVibrate: false,
  updateSettings: vi.fn(),
  restAlertWarning: null,
  dismissWarning: vi.fn(),
  isResting: false,
  onSelectMode: vi.fn(),
  onStopRest: vi.fn(),
  onClose: vi.fn(),
  presetLabel: (seconds: number) => `${seconds}s`,
}

describe('RestTimerOptions (F144.8b2)', () => {
  it('muestra Auto, los 5 presets y los switches de alertas', () => {
    render(<RestTimerOptions {...baseProps} />)
    expect(screen.getByTestId('rest-mode-auto')).toBeTruthy()
    expect(screen.getAllByTestId('rest-preset')).toHaveLength(5)
    expect(screen.getByRole('switch', { name: 'Sonido' })).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'Vibración' })).toBeTruthy()
  })

  it('marca Auto con Lucide Check sin glifo textual (F94)', () => {
    const { rerender } = render(<RestTimerOptions {...baseProps} />)
    const selected = screen.getByTestId('rest-mode-auto')

    expect(selected.getAttribute('aria-pressed')).toBe('true')
    expect(selected.querySelector('svg.lucide-check')).not.toBeNull()
    expect(selected.textContent).not.toContain('✓')

    rerender(<RestTimerOptions {...baseProps} isAuto={false} />)
    const notSelected = screen.getByTestId('rest-mode-auto')

    expect(notSelected.getAttribute('aria-pressed')).toBe('false')
    expect(notSelected.querySelector('svg.lucide-check')).toBeNull()
  })

  it('emite el preset, el switch y el cierre', () => {
    const onSelectMode = vi.fn()
    const updateSettings = vi.fn()
    const onClose = vi.fn()
    render(
      <RestTimerOptions
        {...baseProps}
        onSelectMode={onSelectMode}
        updateSettings={updateSettings}
        onClose={onClose}
      />,
    )
    fireEvent.click(screen.getByText('60s'))
    expect(onSelectMode).toHaveBeenCalledWith(60)

    fireEvent.click(screen.getByRole('switch', { name: 'Sonido' }))
    expect(updateSettings).toHaveBeenCalledWith({ restSound: false })

    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
