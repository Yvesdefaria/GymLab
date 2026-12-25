// @vitest-environment jsdom
// Propósito: El bloque Pulso del detalle de sesión muestra curva accesible, puntos escasos con conteo y pista, estado vacío con actualizar o se ausenta si el reloj nunca se conectó, y etiqueta las calorías del reloj como «según el reloj».
// Cubre: Fase 161 T5 (S4, S6, S8, S9) · Ejecutar: npx vitest run tests/unit/pantallas/wearables/WorkoutHeartRateBlock.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { UseWorkoutHeartRateResult } from '@/hooks/useWearables'

const hoisted = vi.hoisted(() => ({
  view: null as unknown as UseWorkoutHeartRateResult,
}))

vi.mock('@/hooks/useWearables', () => ({
  useWorkoutHeartRate: () => hoisted.view,
  useWearablesOverview: () => ({}),
}))

import { WorkoutHeartRateBlock } from '@/components/wearables/WorkoutHeartRateBlock'

const makePoints = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    t: new Date('2026-12-21T18:32:00').getTime() + index * 60_000,
    bpm: 110 + index * 6,
  }))

const makeView = (
  overrides: Partial<UseWorkoutHeartRateResult> = {},
): UseWorkoutHeartRateResult => ({
  heartRate: null,
  watchCalories: null,
  watchSession: null,
  status: 'notConnected',
  loading: false,
  refresh: vi.fn(async () => {}),
  ...overrides,
})

const renderBlock = (durationMin: number | null = 64) =>
  render(<WorkoutHeartRateBlock workoutId={7} durationMin={durationMin} />)

beforeEach(() => {
  hoisted.view = makeView()
})

afterEach(cleanup)

describe('WorkoutHeartRateBlock', () => {
  it('dibuja la curva con media, máximo, aria-label y calorías según el reloj', () => {
    hoisted.view = makeView({
      status: 'connected',
      heartRate: {
        workoutUid: 'w-7',
        source: 'com.reloj',
        sourceLabel: 'Reloj de prueba',
        avgBpm: 121,
        maxBpm: 158,
        sampleCount: 12,
        curveKind: 'curve',
        points: makePoints(12),
      },
      watchCalories: 412,
      watchSession: {
        id: 's1',
        sessionKey: 'com.reloj:s1',
        startMs: 1,
        endMs: 2,
        localDate: '2026-12-21',
        type: 'strength_training',
        title: 'Pesas',
        calories: 412,
        source: 'com.reloj',
        sourceLabel: 'Reloj de prueba',
      },
    })
    const { container } = renderBlock()
    expect(screen.getByRole('heading', { name: 'Pulso' })).toBeTruthy()
    expect(screen.getByText('lpm de media').parentElement?.textContent).toContain('121')
    expect(screen.getByText('máximo').parentElement?.textContent).toContain('158')
    expect(
      screen.getByRole('img', {
        name: 'Pulso durante la sesión: media 121, máximo 158 lpm',
      }),
    ).toBeTruthy()
    expect(container.querySelector('svg path')).toBeTruthy()
    expect(screen.getByText(/412 kcal según el reloj/)).toBeTruthy()
    expect(screen.getByText(/Reloj de prueba/)).toBeTruthy()
  })

  it('con pocas muestras dibuja puntos sin curva, cuenta mediciones y muestra la pista', () => {
    hoisted.view = makeView({
      status: 'connected',
      heartRate: {
        workoutUid: 'w-7',
        source: 'com.reloj',
        sourceLabel: 'Reloj de prueba',
        avgBpm: 118,
        maxBpm: 140,
        sampleCount: 5,
        curveKind: 'sparse',
        points: makePoints(5),
      },
    })
    const { container } = renderBlock(64)
    expect(container.querySelectorAll('svg [data-dot]').length).toBe(5)
    expect(container.querySelector('svg path')).toBeNull()
    expect(
      screen.getByRole('img', {
        name: 'Pulso durante la sesión: media 118, máximo 140 lpm, 5 mediciones',
      }),
    ).toBeTruthy()
    expect(screen.getByText(/Solo 5 mediciones en 64 min/)).toBeTruthy()
    expect(screen.getByText(/medición continua/)).toBeTruthy()
  })

  it('con una sola muestra usa singular en el conteo y la pista', () => {
    hoisted.view = makeView({
      status: 'connected',
      heartRate: {
        workoutUid: 'w-7',
        source: 'com.reloj',
        sourceLabel: 'Reloj de prueba',
        avgBpm: 96,
        maxBpm: 96,
        sampleCount: 1,
        curveKind: 'sparse',
        points: [{ t: 1, bpm: 96 }],
      },
    })
    renderBlock(20)
    expect(screen.getByText(/Solo 1 medición en 20 min/)).toBeTruthy()
    expect(
      screen.getByRole('img', {
        name: 'Pulso durante la sesión: media 96, máximo 96 lpm, 1 medición',
      }),
    ).toBeTruthy()
  })

  it.each(['connected', 'partial'] as const)(
    'con reloj %s sin pulso muestra Sin pulso en esta sesión con actualizar',
    (status) => {
      const view = makeView({
        status,
        heartRate: null,
        watchCalories: 210,
        watchSession: {
          id: 's1',
          sessionKey: 'com.reloj:s1',
          startMs: 1,
          endMs: 2,
          localDate: '2026-12-21',
          type: 'strength_training',
          title: 'Pesas',
          calories: 210,
          source: 'com.reloj',
          sourceLabel: 'Reloj de prueba',
        },
      })
      hoisted.view = view
      renderBlock()
      expect(screen.getByRole('heading', { name: 'Pulso' })).toBeTruthy()
      expect(screen.getByText('Sin pulso en esta sesión')).toBeTruthy()
      expect(screen.getByText(/Abre la app de tu reloj para que sincronice con Health Connect/)).toBeTruthy()
      expect(screen.getByText(/210 kcal según el reloj/)).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
      expect(view.refresh).toHaveBeenCalledTimes(1)
    },
  )

  it.each(['notConnected', 'unavailable'] as const)(
    'sin reloj conectado ni pulso guardado (%s) no renderiza el bloque',
    (status) => {
      hoisted.view = makeView({ status, heartRate: null, watchCalories: null, watchSession: null })
      const { container } = renderBlock()
      expect(container.firstChild).toBeNull()
      expect(screen.queryByText('Pulso')).toBeNull()
    },
  )

  it('no renderiza nada mientras carga', () => {
    hoisted.view = makeView({ status: 'connected', loading: true })
    const { container } = renderBlock()
    expect(container.firstChild).toBeNull()
  })

  it('etiqueta el pulso live:bluetooth como Bluetooth y atribuye las calorías a la app que las escribió', () => {
    hoisted.view = makeView({
      status: 'connected',
      heartRate: {
        workoutUid: 'w-7',
        source: 'live:bluetooth',
        sourceLabel: 'live:bluetooth',
        avgBpm: 131,
        maxBpm: 160,
        sampleCount: 30,
        coveredMinutes: 20,
        curveKind: 'curve',
        points: makePoints(12),
      },
      watchCalories: 210,
      watchSession: {
        id: 's1',
        sessionKey: 'com.reloj:s1',
        startMs: 1,
        endMs: 2,
        localDate: '2026-12-21',
        type: 'strength_training',
        title: 'Pesas',
        calories: 210,
        source: 'com.reloj',
        sourceLabel: 'Reloj de prueba',
      },
    })
    renderBlock()
    expect(screen.getByText('Bluetooth')).toBeTruthy()
    expect(screen.getByText('Reloj de prueba · 210 kcal según el reloj')).toBeTruthy()
    expect(screen.queryByText(/Bluetooth · 210 kcal/)).toBeNull()
    expect(screen.queryByText(/live:bluetooth/)).toBeNull()
  })

  it('muestra la etiqueta Bluetooth del pulso en vivo aunque no haya calorías', () => {
    hoisted.view = makeView({
      status: 'connected',
      heartRate: {
        workoutUid: 'w-7',
        source: 'live:bluetooth',
        sourceLabel: 'live:bluetooth',
        avgBpm: 131,
        maxBpm: 160,
        sampleCount: 30,
        coveredMinutes: 20,
        curveKind: 'curve',
        points: makePoints(12),
      },
    })
    renderBlock()
    expect(screen.getByText('Bluetooth')).toBeTruthy()
    expect(screen.queryByText(/live:bluetooth/)).toBeNull()
  })

  it('separa la etiqueta del pulso y la de las calorías cuando las escribió otra app', () => {
    hoisted.view = makeView({
      status: 'connected',
      heartRate: {
        workoutUid: 'w-7',
        source: 'com.a',
        sourceLabel: 'App Pulso',
        avgBpm: 131,
        maxBpm: 160,
        sampleCount: 30,
        curveKind: 'curve',
        points: makePoints(12),
      },
      watchCalories: 300,
      watchSession: {
        id: 's1',
        sessionKey: 'com.b:s1',
        startMs: 1,
        endMs: 2,
        localDate: '2026-12-21',
        type: 'strength_training',
        title: 'Pesas',
        calories: 300,
        source: 'com.b',
        sourceLabel: 'App Calorías',
      },
    })
    renderBlock()
    expect(screen.getByText('App Pulso')).toBeTruthy()
    expect(screen.getByText('App Calorías · 300 kcal según el reloj')).toBeTruthy()
    expect(screen.queryByText(/App Pulso · 300 kcal/)).toBeNull()
  })

  it('muestra el pulso guardado aunque el estado actual sea sin conectar', () => {
    hoisted.view = makeView({
      status: 'notConnected',
      heartRate: {
        workoutUid: 'w-7',
        source: 'com.reloj',
        sourceLabel: 'Reloj de prueba',
        avgBpm: 121,
        maxBpm: 158,
        sampleCount: 12,
        curveKind: 'curve',
        points: makePoints(12),
      },
    })
    renderBlock()
    expect(screen.getByText(/lpm de media/)).toBeTruthy()
    expect(screen.getByRole('img')).toBeTruthy()
  })
})
