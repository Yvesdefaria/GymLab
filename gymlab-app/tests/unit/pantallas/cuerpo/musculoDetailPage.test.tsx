// @vitest-environment jsdom
// Propósito: Detalle del explorador (F155.2): principales, también trabaja, mejor peso y slug inválido.
// Cubre: F155.2
// Detalle del explorador (F155.2): principales, también trabaja, mejor peso y slug inválido.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '@/i18n'
import { seedExercises } from '@/data/seed/exercises'
import { MusculoDetailPage } from '@/pages/MusculoDetailPage'

vi.mock('@/hooks/useExerciseCatalog', () => ({
  useExerciseCatalog: () => ({ exercises: [seedExercises[0]], loading: false }),
}))
vi.mock('@/hooks/achievements/TrainingStatsContext', () => ({
  useTrainingStats: () => ({ prMaxWeight: new Map([[1, 62.5]]) }),
}))
vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({ settings: { units: 'kg' }, update: vi.fn(), loaded: true }),
}))

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/musculos/:slug" element={<MusculoDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )

afterEach(cleanup)

describe('MusculoDetailPage', () => {
  it('muestra los principales con el mejor peso registrado', () => {
    renderAt('/musculos/chest')
    expect(screen.getByText('Objetivo principal (1)')).toBeTruthy()
    expect(screen.getByText('Press de pecho con barra')).toBeTruthy()
    expect(screen.getByText('62.5 kg')).toBeTruthy()
    expect(screen.getByText('También trabaja (0)')).toBeTruthy()
  })

  it('clasifica la asistencia en «también trabaja»', () => {
    renderAt('/musculos/deltoids')
    expect(screen.getByText('Objetivo principal (0)')).toBeTruthy()
    expect(screen.getByText('También trabaja (1)')).toBeTruthy()
    expect(screen.getByText('Press de pecho con barra')).toBeTruthy()
  })

  it('degrada con mensaje cuando el slug no existe', () => {
    renderAt('/musculos/neck')
    expect(screen.getByText('Músculo no encontrado.')).toBeTruthy()
  })
})
