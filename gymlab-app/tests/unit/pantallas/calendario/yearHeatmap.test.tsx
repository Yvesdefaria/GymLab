// @vitest-environment jsdom
// Propósito: Heatmap anual: pinta las semanas del dominio y selecciona un día al tocar.
// Cubre: F155.5
// F155.5 — heatmap anual: pinta las semanas del dominio y selecciona un día al tocar.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@/i18n'
import { YearHeatmap } from '@/components/calendar/YearHeatmap'
import { buildYearHeatmap } from '@/domain/calendar'

const TODAY = '2026-11-18'

const workout = (localDate: string, minutes: number) => ({
  localDate,
  startedAt: `${localDate}T10:00:00.000Z`,
  finishedAt: `${localDate}T${String(10 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00.000Z`,
})

const data = buildYearHeatmap(
  [
    workout('2026-11-01', 30),
    workout('2026-11-02', 45),
    workout('2026-11-03', 60),
    workout('2026-11-04', 90),
  ],
  TODAY,
)

afterEach(cleanup)

describe('YearHeatmap (F155.5)', () => {
  it('pinta 53 semanas y resume los días activos', () => {
    render(<YearHeatmap data={data} />)
    expect(screen.getByRole('grid')).toBeTruthy()
    expect(screen.getAllByRole('gridcell')).toHaveLength(371)
    expect(screen.getByText('4 entrenos')).toBeTruthy()
  })

  it('al tocar un día muestra minutos y nivel', () => {
    render(<YearHeatmap data={data} />)
    fireEvent.click(screen.getByRole('gridcell', { name: /^4 de noviembre/ }))
    expect(screen.getByText(/90 min/)).toBeTruthy()
    expect(screen.getByText(/nivel 4\/4/)).toBeTruthy()
  })

  it('un día sin sesión dice descanso y los futuros no se pueden tocar', () => {
    render(<YearHeatmap data={data} />)
    fireEvent.click(screen.getByRole('gridcell', { name: /^5 de noviembre/ }))
    expect(screen.getByText(/descanso/i)).toBeTruthy()

    const future = screen.getByRole('gridcell', { name: /^22 de noviembre de 2026/ })
    fireEvent.click(future)
    expect(screen.getByText(/descanso/i)).toBeTruthy()
  })
})
