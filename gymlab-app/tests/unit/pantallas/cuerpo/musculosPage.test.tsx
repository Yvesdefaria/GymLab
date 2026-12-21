// @vitest-environment jsdom
// Propósito: Lista del explorador (F155.2): los 18 músculos con conteos de principal/también.
// Cubre: F155.2
// Lista del explorador (F155.2): los 18 músculos con conteos de principal/también.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@/i18n'
import { seedExercises } from '@/data/seed/exercises'
import { MusculosPage } from '@/pages/MusculosPage'

vi.mock('@/hooks/useExerciseCatalog', () => ({
  useExerciseCatalog: () => ({ exercises: [seedExercises[0]], loading: false }),
}))
vi.mock('@/hooks/achievements/TrainingStatsContext', () => ({
  useTrainingStats: () => ({ prMaxWeight: new Map() }),
}))

afterEach(cleanup)

describe('MusculosPage', () => {
  it('lista los 18 músculos con sus conteos y link al detalle', () => {
    const { container } = render(
      <MemoryRouter>
        <MusculosPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('Músculos')).toBeTruthy()
    expect(container.querySelectorAll('a[href^="/musculos/"]')).toHaveLength(18)

    const chest = screen.getByRole('link', { name: /Pecho/ })
    expect(chest.getAttribute('href')).toBe('/musculos/chest')
    expect(chest.textContent).toContain('1 principales · 0 también')

    const shoulders = screen.getByRole('link', { name: /Hombro/ })
    expect(shoulders.textContent).toContain('0 principales · 1 también')
  })
})
