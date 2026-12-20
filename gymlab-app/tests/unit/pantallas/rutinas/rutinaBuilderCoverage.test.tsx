// @vitest-environment jsdom
// Propósito: Cobertura en el editor (F155.1): el botón del footer muestra el conteo neutro de los 10 grandes sin series y abre la hoja.
// Cubre: F155.1
// Cobertura en el editor (F155.1): el botón del footer muestra el conteo neutro de los
// 10 grandes sin series y abre la hoja. Es la superficie, no el cálculo (eso es dominio).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@/i18n'
import { RutinaBuilderPage } from '@/pages/RutinaBuilderPage'
import { seedExercises } from '@/data/seed/exercises'

vi.mock('@/hooks/useRoutineDraft', () => ({
  useRoutineDraft: () => ({
    title: 'Full body',
    objective: 'volumen',
    level: 'principiante',
    description: '',
    days: [
      {
        name: 'Día 1',
        items: [
          {
            exerciseId: 1,
            exerciseName: 'Press de pecho con barra',
            targetSets: 4,
            targetReps: 8,
            restSec: 90,
          },
        ],
      },
    ],
    saving: false,
    notFound: false,
    pickingDay: null,
    restored: false,
    setTitle: vi.fn(),
    setObjective: vi.fn(),
    setLevel: vi.fn(),
    setDescription: vi.fn(),
    addDay: vi.fn(),
    removeDay: vi.fn(),
    updateDayName: vi.fn(),
    addItemToDay: vi.fn(),
    updateItem: vi.fn(),
    removeItem: vi.fn(),
    reorderItems: vi.fn(),
    reorderDays: vi.fn(),
    setPickingDay: vi.fn(),
    save: vi.fn(),
    discard: vi.fn(),
  }),
}))

// Solo el press de banca: pecho directo; de los 10 grandes quedan 9 sin series.
vi.mock('@/hooks/useExerciseCatalog', () => ({
  useExerciseCatalog: () => ({ exercises: [seedExercises[0]], loading: false }),
}))

afterEach(cleanup)

describe('RutinaBuilderPage — cobertura planeada', () => {
  it('muestra el contador neutro y abre la hoja', () => {
    render(
      <MemoryRouter initialEntries={['/rutinas/nueva']}>
        <RutinaBuilderPage />
      </MemoryRouter>,
    )

    const counter = screen.getByText(/9 sin series/)
    expect(counter.className).toContain('text-muted')
    expect(counter.className).not.toContain('text-danger')

    fireEvent.click(screen.getByRole('button', { name: /Cobertura/ }))
    expect(screen.getByText('Cobertura planeada')).toBeTruthy()
  })
})
