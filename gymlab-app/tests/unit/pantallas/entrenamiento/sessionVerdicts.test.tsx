// @vitest-environment jsdom
// Propósito: Lista de veredictos (F155.3): pinta lo que devuelve el dominio, sin calcular reglas.
// Cubre: F155.3
// Lista de veredictos (F155.3): pinta lo que devuelve el dominio, sin calcular reglas.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@/i18n'
import { SessionVerdictList } from '@/components/workout/SessionVerdicts'
import type { SessionVerdict } from '@/hooks/useSessionVerdicts'

const verdicts: SessionVerdict[] = [
  {
    exerciseId: 1,
    name: 'Press de pecho con barra',
    result: { verdict: 'up', reason: 'allTop', weightKg: 62.5, reps: '5-8', workingWeightKg: 60 },
  },
  {
    exerciseId: 2,
    name: 'Remo con barra',
    result: { verdict: 'hold', reason: 'hold', weightKg: 60, reps: '7', workingWeightKg: 60 },
  },
  {
    exerciseId: 3,
    name: 'Sentadilla',
    result: { verdict: 'down', reason: 'clearMiss', weightKg: 57, reps: '5-8', workingWeightKg: 60 },
  },
  {
    exerciseId: 4,
    name: 'Curl en polea',
    result: { verdict: 'no-plan', reason: 'noPlan', weightKg: null, reps: null, workingWeightKg: null },
  },
]

afterEach(cleanup)

describe('SessionVerdictList', () => {
  it('muestra chips y sugerencias en tono informativo', () => {
    const { container } = render(<SessionVerdictList verdicts={verdicts} units="kg" />)

    expect(screen.getByText('Próxima sesión')).toBeTruthy()
    expect(screen.getByText('Press de pecho con barra')).toBeTruthy()
    expect(screen.getByText('Subir')).toBeTruthy()
    expect(screen.getByText('62.5 kg · 5-8')).toBeTruthy()
    expect(screen.getByText('Mantener')).toBeTruthy()
    expect(screen.getByText('Mismo peso · busca 7')).toBeTruthy()
    expect(screen.getByText('Bajar')).toBeTruthy()
    expect(screen.getByText('Sin plan')).toBeTruthy()
    expect(screen.getByText('Sin plan registrado')).toBeTruthy()

    // Ni «bajar» ni «deload» son errores: no se usa el rojo de danger.
    expect(container.querySelector('[class*="text-danger"]')).toBeNull()
  })
})
