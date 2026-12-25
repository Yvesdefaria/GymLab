// @vitest-environment jsdom
// Propósito: La curva de pulso corta la línea en los puntos marcados con hueco > 2 min en vez de unirlos.
// Cubre: Fase 161 T8b (S10) · Ejecutar: npx vitest run tests/unit/pantallas/wearables/HeartRateChartGaps.test.tsx
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import '@/i18n'
import { HeartRateChart } from '@/components/wearables/HeartRateChart'

afterEach(cleanup)

describe('HeartRateChart — huecos en vivo', () => {
  it('dibuja un trazo por segmento sin unir el hueco', () => {
    const base = Date.parse('2026-12-24T10:00:00.000Z')
    const { container } = render(
      <HeartRateChart
        curveKind="curve"
        avgBpm={125}
        maxBpm={135}
        sampleCount={20}
        points={[
          { t: base, bpm: 120 },
          { t: base + 60_000, bpm: 125 },
          { t: base + 4 * 60_000, bpm: 130, breakBefore: true },
          { t: base + 5 * 60_000, bpm: 135 },
        ]}
      />,
    )
    const paths = container.querySelectorAll('svg path')
    expect(paths).toHaveLength(2)
    expect(paths[0]!.getAttribute('d')!.match(/[ML]/g)).toHaveLength(2)
    expect(paths[1]!.getAttribute('d')!.match(/[ML]/g)).toHaveLength(2)
    expect(paths[0]!.getAttribute('d')).not.toBe(paths[1]!.getAttribute('d'))
  })
})
