// @vitest-environment jsdom
// Propósito: el cambio de peso a 30 días usa la misma unidad que el peso grande.
// Cubre: F160.F · Ejecutar: npm test -- cuerpoStatsUnits
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { Units } from '@/domain/settings'
import { addLocalDays, toLocalDateStr } from '@/domain/dates'
import type { BodyWeightEntry } from '@/domain/types'

const state = vi.hoisted(() => ({ units: 'kg' as Units }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => `${key}|${JSON.stringify(opts ?? {})}`,
    i18n: { language: 'es' },
  }),
}))
vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({ settings: { units: state.units }, loaded: true }),
}))
// Los gráficos no participan de la regla y arrastran recharts.
vi.mock('@/components/stats/CompositionChart', () => ({ CompositionChart: () => null }))
vi.mock('@/components/stats/CompositionDonut', () => ({ CompositionDonut: () => null }))
vi.mock('@/components/stats/ImcChart', () => ({ ImcChart: () => null }))
vi.mock('@/components/stats/RatiosChart', () => ({ RatiosChart: () => null }))
vi.mock('@/components/stats/StatsRangeBar', () => ({ StatsRangeBar: () => null }))
vi.mock('@/components/profile/BodyWeightChart', () => ({ BodyWeightChart: () => null }))
vi.mock('@/components/body/BodyMeasurementsChart', () => ({ BodyMeasurementsChart: () => null }))
vi.mock('@/components/body/SkinfoldChart', () => ({ SkinfoldChart: () => null }))

import { CuerpoStats } from '@/components/stats/CuerpoStats'

const entries = [
  { id: 1, localDate: addLocalDays(toLocalDateStr(), -20), weightKg: 80 },
  { id: 2, localDate: toLocalDateStr(), weightKg: 79 },
] as BodyWeightEntry[]

const renderStats = () =>
  render(
    <CuerpoStats
      weightEntries={entries}
      measurementEntries={[]}
      skinfoldEntries={[]}
      heightCm={175}
      sex="male"
    />,
  ).container.textContent ?? ''

afterEach(() => cleanup())

describe('CuerpoStats: unidad del cambio a 30 días', () => {
  it('en libras convierte el cambio y nombra la unidad', () => {
    state.units = 'lb'
    expect(renderStats()).toContain('stats.delta30d|{"delta":"-2,2","unit":"lb"}')
  })

  it('en kg queda como antes', () => {
    state.units = 'kg'
    expect(renderStats()).toContain('stats.delta30d|{"delta":"-1","unit":"kg"}')
  })
})
