// @vitest-environment jsdom
// Propósito: Hoja de cobertura planeada (F155.1): resumen de la rutina, top-6 de series directas, los 10 grandes sin series y el resto como detalle.
// Cubre: F155.1
// Hoja de cobertura planeada (F155.1): resumen de la rutina, top-6 de series directas,
// los 10 grandes sin series y el resto como detalle. Todo en tono neutro.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@/i18n'
import { RoutineCoverageSheet } from '@/components/routines/RoutineCoverageSheet'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'
import type { RoutineCoverage } from '@/hooks/useRoutineCoverage'

vi.mock('@/components/body/MuscleDummy', () => ({
  MuscleDummy: ({ view }: { view: string }) => <div data-testid={`map-${view}`} />,
}))

const zeros = (): Record<MuscleSlug, number> =>
  Object.fromEntries(MUSCLE_SLUGS.map((slug) => [slug, 0])) as Record<MuscleSlug, number>

const coverage = (over: Partial<RoutineCoverage> = {}): RoutineCoverage => ({
  ready: true,
  plannedSets: 42,
  dayCount: 3,
  direct: {
    ...zeros(),
    chest: 15,
    'upper-back': 14,
    quadriceps: 18,
    deltoids: 12,
    biceps: 9,
    triceps: 9,
    gluteal: 6,
    abs: 6,
  },
  assistance: { ...zeros(), hamstring: 1.2, calves: 0.8 },
  maxDirect: 18,
  top: ['quadriceps', 'chest', 'upper-back', 'deltoids', 'biceps', 'triceps'],
  mainMissing: ['hamstring', 'calves'],
  ...over,
})

afterEach(cleanup)

describe('RoutineCoverageSheet', () => {
  it('muestra el resumen, el top-6 y los grandes sin series', () => {
    const { container } = render(<RoutineCoverageSheet coverage={coverage()} onClose={() => {}} />)

    expect(screen.getByText('Cobertura planeada')).toBeTruthy()
    expect(screen.getByText('42 series planificadas · 3 días')).toBeTruthy()
    expect(screen.getByText('Cuádriceps')).toBeTruthy()
    expect(screen.getByText('Sin series directas (2)')).toBeTruthy()
    expect(screen.getByText('Isquiotibiales')).toBeTruthy()
    expect(screen.getByText('solo asistencia (1.2)')).toBeTruthy()
    expect(screen.getByText('Gemelos')).toBeTruthy()
    expect(screen.getByText('También')).toBeTruthy()
    expect(screen.getByText('Trapecio')).toBeTruthy()
    expect(screen.getByTestId('map-front')).toBeTruthy()
    expect(screen.getByTestId('map-back')).toBeTruthy()

    // Neutro: la hoja no usa el rojo de error en ningún lado.
    expect(container.querySelector('[class*="text-danger"]')).toBeNull()
  })

  it('sin grandes pendientes lo dice en vez de listar', () => {
    render(<RoutineCoverageSheet coverage={coverage({ mainMissing: [] })} onClose={() => {}} />)
    expect(screen.getByText('Los 10 principales tienen trabajo directo.')).toBeTruthy()
  })

  it('con un solo día usa el singular', () => {
    render(<RoutineCoverageSheet coverage={coverage({ dayCount: 1 })} onClose={() => {}} />)
    expect(screen.getByText('42 series planificadas · 1 día')).toBeTruthy()
  })

  it('con la rutina vacía muestra el estado vacío', () => {
    render(
      <RoutineCoverageSheet
        coverage={coverage({ plannedSets: 0, direct: zeros(), maxDirect: 0, top: [], mainMissing: [...MUSCLE_SLUGS].slice(0, 10) })}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Añade ejercicios para ver la cobertura.')).toBeTruthy()
  })

  it('mientras carga el catálogo no inventa números', () => {
    render(<RoutineCoverageSheet coverage={coverage({ ready: false })} onClose={() => {}} />)
    expect(screen.getByText('Cargando catálogo…')).toBeTruthy()
    expect(screen.queryByText('42 series planificadas · 3 días')).toBeNull()
  })

  it('cierra con la X', () => {
    const onClose = vi.fn()
    render(<RoutineCoverageSheet coverage={coverage()} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
