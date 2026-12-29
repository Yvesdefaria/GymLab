// @vitest-environment jsdom
// Propósito: la ficha de técnica se anuncia como diálogo, nombra su botón de cerrar y se cierra con Escape.
// Cubre: F160.F · Ejecutar: npm test -- techniqueChecklistDialog
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'es' } }),
}))
vi.mock('@/hooks/useExerciseCatalog', () => ({ useExerciseCatalog: () => ({ exercises: [] }) }))

import { TechniqueChecklist } from '@/components/session/TechniqueChecklist'

afterEach(() => cleanup())

// Con puntos propios y sin datos: son dos salidas distintas del componente.
describe.each(['press-banca', 'no-existe'])('ficha de técnica (%s)', (slug) => {
  it('es un diálogo con nombre y su botón cierra', () => {
    const onClose = vi.fn()
    const { getByRole } = render(
      <TechniqueChecklist exerciseSlug={slug} exerciseName="Press banca" onClose={onClose} />,
    )
    expect(getByRole('dialog', { name: 'Press banca' })).toBeTruthy()
    fireEvent.click(getByRole('button', { name: 'workout.cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Escape la cierra', () => {
    const onClose = vi.fn()
    render(<TechniqueChecklist exerciseSlug={slug} exerciseName="Press banca" onClose={onClose} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
