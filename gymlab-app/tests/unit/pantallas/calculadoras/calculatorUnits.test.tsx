// @vitest-environment jsdom
// Propósito: Calculadoras y campos de peso siguen la unidad elegida (S1): en kg nada cambia; en libras se muestra lb, se convierte una vez al calcular/guardar y volver a mostrar da el número escrito; el campo convierte si cambia la unidad con un valor puesto.
// Cubre: Fase 160 T5 (S1) · Ejecutar: npm test -- calculatorUnits
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import type { Units } from '@/domain/settings'
import type { PRRecord, SkinfoldEntry } from '@/domain/types'
import { parseWeightToKg } from '@/domain/settings'
import '@/i18n'
import { i18n } from '@/i18n'

const state = vi.hoisted(() => ({
  units: 'kg' as Units,
  profile: { heightCm: null as number | null, weightKg: null as number | null, sex: 'hombre' as const },
  prMap: new Map<number, PRRecord>(),
  entries: [] as SkinfoldEntry[],
  today: undefined as SkinfoldEntry | undefined,
  saveToday: vi.fn(
    async (_data: {
      age: number
      weightKg: number | null
      sites: Record<string, number>
    }) => {},
  ),
}))

vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({
    settings: { units: state.units, language: 'es' },
    update: vi.fn(),
    loaded: true,
  }),
  useSetting: () => state.units,
}))

vi.mock('@/hooks/useBodyProfile', () => ({
  useBodyProfile: () => ({
    age: 30,
    heightCm: state.profile.heightCm,
    weightKg: state.profile.weightKg,
    sex: state.profile.sex,
    bodySex: state.profile.sex === 'hombre' ? 'male' : 'female',
  }),
}))

vi.mock('@/hooks/useAgePrefill', () => ({ useAgePrefill: () => {} }))
vi.mock('@/hooks/useExerciseCatalog', () => ({ useExerciseCatalog: () => ({ exercises: [] }) }))
vi.mock('@/hooks/achievements/TrainingStatsContext', () => ({
  useTrainingStats: () => ({ prMap: state.prMap }),
}))
vi.mock('@/hooks/useSkinfolds', () => ({
  useSkinfolds: () => ({
    entries: state.entries,
    today: state.today,
    saveToday: state.saveToday,
    saveEntry: vi.fn(),
    remove: vi.fn(),
  }),
}))
vi.mock('@/hooks/useMetaValue', () => ({ useMetaValue: () => 'male' }))
vi.mock('@/components/body/SexSelector', () => ({ SexSelector: () => null }))
vi.mock('@/components/body/SkinfoldChart', () => ({ SkinfoldChart: () => null }))

import { OneRepMaxPage } from '@/pages/OneRepMaxPage'
import { ImcPage } from '@/pages/ImcPage'
import { CaloriasPage } from '@/pages/CaloriasPage'
import { AguaPage } from '@/pages/AguaPage'
import { GrasaCorporalPage } from '@/pages/GrasaCorporalPage'
import { NavyCalculator } from '@/components/calculators/NavyCalculator'
import { OneRmRecordCard } from '@/components/calculators/OneRmRecordCard'
import { BodyFatResultCard } from '@/components/body/BodyFatResultCard'
import { BenchmarkTests } from '@/components/benchmark/BenchmarkTests'

const withRouter = (ui: ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

const change = (selector: string, value: string) => {
  const input = document.querySelector(selector) as HTMLInputElement | null
  if (!input) throw new Error(`input no encontrado: ${selector}`)
  fireEvent.change(input, { target: { value } })
  return input
}

beforeEach(async () => {
  await i18n.changeLanguage('es')
  state.units = 'kg'
  state.profile = { heightCm: null, weightKg: null, sex: 'hombre' }
  state.prMap = new Map()
  state.entries = []
  state.today = undefined
  state.saveToday.mockClear()
})

afterEach(() => cleanup())

describe('OneRepMaxPage en kg y lb', () => {
  it('en kg conserva textos y valores de siempre', () => {
    state.units = 'kg'
    withRouter(<OneRepMaxPage />)
    change('input[placeholder="80"]', '80')
    change('input[placeholder="5"]', '5')
    const result = screen.getByTestId('one-rm-result')
    expect(result.textContent).toContain('Fórmula de Brzycki: 90 kg')
    expect(document.body.textContent).toContain('Epley')
    expect(document.body.textContent).toContain('93,5 kg')
  })

  it('en lb convierte al calcular, muestra lb y el input no deriva', () => {
    state.units = 'lb'
    withRouter(<OneRepMaxPage />)
    const weight = change('input[placeholder="80"]', '135')
    change('input[placeholder="5"]', '5')
    fireEvent.blur(weight)
    expect(weight.value).toBe('135')
    const result = screen.getByTestId('one-rm-result')
    expect(result.textContent).toContain('Fórmula de Brzycki: 151,9 lb')
    expect(result.textContent).not.toContain('90 kg')
  })

  it('al cambiar de unidad con un valor en el campo lo convierte', () => {
    state.units = 'kg'
    const view = withRouter(<OneRepMaxPage />)
    const weight = change('input[placeholder="80"]', '100')
    fireEvent.blur(weight)
    expect(weight.value).toBe('100')
    state.units = 'lb'
    view.rerender(
      <MemoryRouter>
        <OneRepMaxPage />
      </MemoryRouter>,
    )
    expect(weight.value).toBe('220.5')
    state.units = 'kg'
    view.rerender(
      <MemoryRouter>
        <OneRepMaxPage />
      </MemoryRouter>,
    )
    expect(weight.value).toBe('100')
  })
})

describe('OneRmRecordCard', () => {
  const pr: PRRecord = {
    exerciseId: 1,
    weightKg: 85,
    reps: 5,
    date: '2026-01-01T12:00:00.000Z',
    estimated1RM: 95.6,
  }

  it('en kg mantiene el texto original', () => {
    render(<OneRmRecordCard pr={pr} estimateKg={null} lang="es" units="kg" />)
    expect(document.body.textContent).toContain('95.6 kg')
    expect(document.body.textContent).toContain('desde 85 kg × 5 reps')
  })

  it('en lb convierte récord y origen', () => {
    render(<OneRmRecordCard pr={pr} estimateKg={null} lang="es" units="lb" />)
    expect(document.body.textContent).toContain('210.8 lb')
    expect(document.body.textContent).toContain('desde 187.4 lb × 5 reps')
  })
})

describe('ImcPage en lb', () => {
  it('pide el peso en lb y muestra el rango saludable en lb', () => {
    state.units = 'lb'
    withRouter(<ImcPage />)
    expect(screen.getByText('Peso (lb)')).toBeTruthy()
    change('input[placeholder="70"]', '135')
    change('input[placeholder="175"]', '175')
    const body = document.body.textContent ?? ''
    expect(body).toContain('lb')
    expect(body).toContain('124,9')
    expect(body).toContain('168,1')
    expect(screen.getByTestId('imc-result').textContent).not.toContain(' kg')
  })
})

describe('CaloriasPage en lb', () => {
  it('etiqueta el peso en lb y calcula con los kg equivalentes', () => {
    state.units = 'lb'
    withRouter(<CaloriasPage />)
    expect(screen.getByText('Peso (lb)')).toBeTruthy()
    change('input[placeholder="25"]', '30')
    change('input[placeholder="70"]', '135')
    change('input[placeholder="175"]', '175')
    const result = screen.getByTestId('calorias-result')
    expect(result.textContent).toContain('1873')
    expect(result.textContent).toContain('kcal')
    expect(document.body.textContent).not.toContain('Peso (kg)')
  })
})

describe('AguaPage en lb', () => {
  it('pide el peso en lb y calcula con los kg equivalentes', () => {
    state.units = 'lb'
    withRouter(<AguaPage />)
    change('input[placeholder="70"]', '135')
    const result = screen.getByTestId('agua-result')
    expect(result.textContent).toContain('1,8')
    expect(result.textContent).toContain('L')
    expect(document.body.textContent).toContain('lb')
  })
})

describe('GrasaCorporalPage en lb', () => {
  it('guarda en kg y al rehidratar muestra el mismo número escrito', async () => {
    state.units = 'lb'
    const view = withRouter(<GrasaCorporalPage />)
    change('input[placeholder="75"]', '135')
    change('input[placeholder="30"]', '30')
    change('#pliegue-pectoral', '20')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar registro' }))
    await waitFor(() => expect(state.saveToday).toHaveBeenCalledTimes(1))
    const saved = state.saveToday.mock.calls[0]?.[0]
    expect(saved?.weightKg).toBeCloseTo(parseWeightToKg(135, 'lb'), 5)
    expect(saved?.age).toBe(30)
    expect(saved?.sites).toEqual({ pectoral: 20 })

    state.today = {
      id: 1,
      localDate: '2026-12-28',
      sex: 'male',
      age: 30,
      weightKg: saved?.weightKg ?? 0,
      sites: { pectoral: 20 },
      createdAt: '2026-12-28T10:00:00.000Z',
    } as SkinfoldEntry
    state.entries = [state.today]
    view.rerender(
      <MemoryRouter>
        <GrasaCorporalPage />
      </MemoryRouter>,
    )
    await waitFor(() => {
      const input = document.querySelector('input[placeholder="75"]') as HTMLInputElement
      expect(input.value).toBe('135')
    })
  })
})

describe('BodyFatResultCard y NavyCalculator en lb', () => {
  it('BodyFatResultCard muestra las masas en lb', () => {
    render(
      <BodyFatResultCard
        active={{ bodyFatPct: 20, bodyDensity: 1.05, protocol: '3' }}
        hasAge
        weightNum={parseWeightToKg(135, 'lb')}
        sex="male"
        units="lb"
      />,
    )
    const text = document.body.textContent ?? ''
    expect(text).toContain('26.9 lb')
    expect(text).not.toContain('12.2 kg')
  })

  it('NavyCalculator etiqueta el peso opcional en lb y da masas en lb', () => {
    state.units = 'lb'
    render(<NavyCalculator />)
    expect(screen.getByText('Peso (lb, opcional)')).toBeTruthy()
    change('input[placeholder="175"]', '175')
    change('input[placeholder="38"]', '38')
    change('input[placeholder="80"]', '80')
    change('input[placeholder="75"]', '135')
    fireEvent.click(screen.getByRole('button', { name: 'Calcular' }))
    const result = screen.getByTestId('navy-result')
    expect(result.textContent).toContain('117,7 lb')
    expect(result.textContent).toContain('17,4 lb')
    expect(result.textContent).not.toContain('53.3 kg')
  })
})

describe('BenchmarkTests', () => {
  it('en lb rotula los campos en lb y guarda en kg', async () => {
    state.units = 'lb'
    const onAdd = vi.fn(
      async (_data: { weightKg: number; bodyWeightKg?: number; reps: number }) => {},
    )
    render(<BenchmarkTests results={[]} onAdd={onAdd} />)
    fireEvent.click(screen.getByRole('button', { name: /Nuevo test/ }))
    const weight = screen.getByLabelText('Peso (lb)')
    const bodyWeight = screen.getByLabelText('Peso corporal (lb)')
    fireEvent.change(weight, { target: { value: '135' } })
    fireEvent.change(bodyWeight, { target: { value: '200' } })
    fireEvent.change(screen.getByLabelText('Reps'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1))
    const payload = onAdd.mock.calls[0]?.[0]
    expect(payload?.weightKg).toBeCloseTo(parseWeightToKg(135, 'lb'), 5)
    expect(payload?.bodyWeightKg).toBeCloseTo(parseWeightToKg(200, 'lb'), 5)
    expect(payload?.reps).toBe(5)
  })

  it('en kg conserva los rótulos de siempre', () => {
    state.units = 'kg'
    render(<BenchmarkTests results={[]} onAdd={vi.fn(async () => {})} />)
    fireEvent.click(screen.getByRole('button', { name: /Nuevo test/ }))
    expect(screen.getByLabelText('Peso (kg)')).toBeTruthy()
    expect(screen.getByLabelText('Peso corporal (kg)')).toBeTruthy()
  })
})
