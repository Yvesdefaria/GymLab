// @vitest-environment jsdom
// Propósito: Red de seguridad para extraer components/stats a components/charts.
// Cubre: F144/T2
// F144/T2 — red de seguridad para extraer components/stats a components/charts.
// Caracteriza el comportamiento visible de los primitivos que se mueven:
// ChartCard, StatRow, RangePills, TrendBadge, ChartSizing y StatsRangeContext.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@/i18n'
import { ChartCard } from '@/components/charts/ChartCard'
import { ChartCardVariantProvider } from '@/components/charts/ChartCardVariant'
import { ChartHeightProvider, useChartHeight } from '@/components/charts/ChartSizing'
import { DrillDownPanel } from '@/components/charts/DrillDownPanel'
import { RangePills } from '@/components/charts/RangePills'
import { StatRow } from '@/components/charts/StatRow'
import { StatsHero } from '@/components/charts/StatsHero'
import { StatsRangeProvider, useStatsRange } from '@/components/charts/StatsRangeContext'
import { StatsSection } from '@/components/charts/StatsSection'
import { StatsStatRow } from '@/components/charts/StatsStatRow'
import { TrendBadge } from '@/components/charts/TrendBadge'

afterEach(cleanup)

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
})

const ProbeHeight = () => {
  const height = useChartHeight('area')
  return <span data-testid="height">{height === null ? 'null' : height}</span>
}

const ProbeRange = () => {
  const { range, setRange, global } = useStatsRange()
  return (
    <div>
      <span data-testid="range">{`${range}:${global}`}</span>
      <button onClick={() => setRange(90)}>set-90</button>
    </div>
  )
}

describe('ChartCard', () => {
  it('panel: renderiza título, subtítulo, stats, contenido y footer', () => {
    render(
      <ChartCard
        title="Volumen"
        subtitle="Últimos 28 días"
        stats={<span>stats</span>}
        footer={<span>footer</span>}
      >
        <span>gráfico</span>
      </ChartCard>,
    )
    expect(screen.getByText('Volumen')).toBeTruthy()
    expect(screen.getByText('Últimos 28 días')).toBeTruthy()
    expect(screen.getByText('stats')).toBeTruthy()
    expect(screen.getByText('gráfico')).toBeTruthy()
    expect(screen.getByText('footer')).toBeTruthy()
  })

  it('minimal: conserva título y contenido sin la tarjeta', () => {
    const { container } = render(
      <ChartCardVariantProvider variant="minimal">
        <ChartCard title="Minimal">
          <span>contenido-minimal</span>
        </ChartCard>
      </ChartCardVariantProvider>,
    )
    expect(screen.getByText('Minimal')).toBeTruthy()
    expect(screen.getByText('contenido-minimal')).toBeTruthy()
    expect(container.querySelector('section')).toBeTruthy()
  })
})

describe('StatRow', () => {
  it('minimal: formatea número, decimal, porcentaje y volumen; muestra tendencia', () => {
    render(
      <ChartCardVariantProvider variant="minimal">
        <StatRow
          stats={[
            { value: 1500, label: 'Volumen', format: 'volume' },
            { value: 42.44, label: 'Peso', format: 'decimal' },
            { value: 50, label: 'Ratio', format: 'percent' },
            { value: 3, label: 'Series', prefix: '+', suffix: 's', trend: 12 },
          ]}
        />
      </ChartCardVariantProvider>,
    )
    expect(screen.getByText('1.5k')).toBeTruthy()
    expect(screen.getByText('42.4')).toBeTruthy()
    expect(screen.getByText('50%')).toBeTruthy()
    expect(screen.getByText('+3s')).toBeTruthy()
    expect(screen.getByText('+12%')).toBeTruthy()
  })

  it('panel: pinta las etiquetas de cada métrica', () => {
    render(<StatRow stats={[{ value: 10, label: 'Series' }]} />)
    expect(screen.getByText('Series')).toBeTruthy()
  })
})

describe('RangePills', () => {
  it('marca el rango activo y emite el valor elegido', () => {
    const onChange = vi.fn()
    render(<RangePills value={30} onChange={onChange} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(3)
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true')
    expect(buttons[1].getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(buttons[1])
    expect(onChange).toHaveBeenCalledWith(90)

    fireEvent.click(buttons[2])
    expect(onChange).toHaveBeenCalledWith(0)
  })
})

describe('TrendBadge', () => {
  it('autoselecciona tono por signo y respeta el tono explícito', () => {
    const { rerender } = render(<TrendBadge value={12} label="vs anterior" />)
    expect(screen.getByText('+12% vs anterior')).toBeTruthy()

    rerender(<TrendBadge value={-8} label="vs anterior" />)
    expect(screen.getByText('-8% vs anterior')).toBeTruthy()

    rerender(<TrendBadge value={0} label="sin cambio" />)
    expect(screen.getByText('0% sin cambio')).toBeTruthy()

    rerender(<TrendBadge value={5} label="alerta" tone="alert" />)
    expect(screen.getByText('+5% alerta').closest('div')?.className).toContain('text-danger')
  })
})

describe('ChartSizing', () => {
  it('devuelve la altura del provider y null sin contexto', () => {
    const { rerender } = render(<ProbeHeight />)
    expect(screen.getByTestId('height').textContent).toBe('null')

    rerender(
      <ChartHeightProvider value={{ area: 110, bar: 120, donut: 160 }}>
        <ProbeHeight />
      </ChartHeightProvider>,
    )
    expect(screen.getByTestId('height').textContent).toBe('110')
  })
})

describe('StatsRangeContext', () => {
  it('usa el rango global cuando hay provider y permite cambiarlo', () => {
    render(
      <StatsRangeProvider range={30} setRange={() => {}}>
        <ProbeRange />
      </StatsRangeProvider>,
    )
    expect(screen.getByTestId('range').textContent).toBe('30:true')
  })

  it('cae a un rango local de 30 días sin provider', () => {
    render(<ProbeRange />)
    expect(screen.getByTestId('range').textContent).toBe('30:false')
    fireEvent.click(screen.getByText('set-90'))
    expect(screen.getByTestId('range').textContent).toBe('90:false')
  })
})

describe('StatsHero', () => {
  it('renderiza eyebrow, valor, unidad, delta y children', () => {
    render(
      <StatsHero eyebrow="Volumen" value="12.5" unit="k" delta="+8% vs mes">
        <span>hijo</span>
      </StatsHero>,
    )
    expect(screen.getByText('Volumen')).toBeTruthy()
    expect(screen.getByText('12.5')).toBeTruthy()
    expect(screen.getByText('k')).toBeTruthy()
    expect(screen.getByText('+8% vs mes')).toBeTruthy()
    expect(screen.getByText('hijo')).toBeTruthy()
  })
})

describe('StatsSection', () => {
  it('renderiza título, meta, contenido y footer', () => {
    render(
      <StatsSection title="Sección" meta="30 d" footer={<span>pie</span>}>
        <span>cuerpo</span>
      </StatsSection>,
    )
    expect(screen.getByText('Sección')).toBeTruthy()
    expect(screen.getByText('30 d')).toBeTruthy()
    expect(screen.getByText('cuerpo')).toBeTruthy()
    expect(screen.getByText('pie')).toBeTruthy()
  })
})

describe('StatsStatRow', () => {
  it('renderiza los ítems en 2 o 3 columnas', () => {
    const { container } = render(
      <StatsStatRow
        columns={2}
        items={[
          { value: '10', label: 'Series' },
          { value: '1.2k', label: 'Volumen', color: 'bg-gold' },
        ]}
      />,
    )
    expect(screen.getByText('10')).toBeTruthy()
    expect(screen.getByText('Series')).toBeTruthy()
    expect(screen.getByText('1.2k')).toBeTruthy()
    expect(screen.getByText('Volumen')).toBeTruthy()
    expect(container.querySelector('.grid-cols-2')).toBeTruthy()
    expect(container.querySelector('i[aria-hidden]')).toBeTruthy()
  })
})

describe('DrillDownPanel', () => {
  it('muestra el detalle y cierra con el botón', () => {
    const onClose = vi.fn()
    render(
      <DrillDownPanel
        data={{ title: '12 may', subtitle: 'Pecho', metrics: [{ label: 'Series', value: '4' }] }}
        onClose={onClose}
      />,
    )
    expect(screen.getByText('12 may')).toBeTruthy()
    expect(screen.getByText('Pecho')).toBeTruthy()
    expect(screen.getByText('Series')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Cerrar detalle'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
