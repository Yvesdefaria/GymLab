// @vitest-environment jsdom
// Propósito: La sesión en curso y el resumen muestran las reps a peso corporal con la clave plural real (workout.repsPesoCorporal) en ES y EN, sin filtrar la clave cruda.
// Cubre: Fase 160 T1 (S5)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { applyLanguage, i18n } from '@/i18n'

vi.mock('@/components/journal/SessionJournalSheet', () => ({
  SessionJournalSheet: () => null,
}))
vi.mock('@/components/session/SessionImageExport', () => ({
  SessionImageExport: () => null,
}))
vi.mock('@/components/workout/SessionVerdicts', () => ({
  SessionVerdicts: () => null,
}))
vi.mock('@/hooks/useSessionPhotoData', () => ({
  useSessionPhotoData: () => null,
}))
vi.mock('@/hooks/useWorkouts', () => ({
  useWorkout: () => ({ workout: undefined, sets: [] }),
}))

import { SessionProgress } from '@/components/workout/SessionProgress'
import { SessionSummaryView } from '@/components/workout/SessionSummaryView'

const progressProps = {
  pct: 50,
  totalVolume: 1000,
  bodyweightReps: 3,
  units: 'kg' as const,
  completedSets: 2,
  totalSets: 4,
  completedExercises: 1,
  exerciseCount: 2,
}

const summaryProps = {
  workoutId: 1,
  totalVolume: 1000,
  bodyweightReps: 3,
  completedSets: 2,
  totalSets: 4,
  durationMin: 42,
  prCount: 0,
  exerciseCount: 2,
  streak: 0,
  skippedSets: 0,
  units: 'kg',
  unitKey: 'kg' as const,
}

beforeEach(async () => {
  await applyLanguage('es')
})

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('es')
})

describe('reps a peso corporal en sesión', () => {
  it('SessionProgress muestra el texto plural real en ES y EN', async () => {
    const esView = render(<SessionProgress {...progressProps} />)
    expect(esView.container.textContent).toContain('3 reps de peso corporal')
    expect(esView.container.textContent).not.toContain('session.repsPesoCorporal')
    cleanup()

    await applyLanguage('en')
    const enView = render(<SessionProgress {...progressProps} />)
    expect(enView.container.textContent).toContain('3 bodyweight reps')
    expect(enView.container.textContent).not.toContain('session.repsPesoCorporal')
  })

  it('SessionSummaryView muestra el texto plural real en ES y EN', async () => {
    const esView = render(
      <MemoryRouter>
        <SessionSummaryView {...summaryProps} />
      </MemoryRouter>,
    )
    expect(esView.container.textContent).toContain('3 reps de peso corporal')
    expect(esView.container.textContent).not.toContain('session.repsPesoCorporal')
    cleanup()

    await applyLanguage('en')
    const enView = render(
      <MemoryRouter>
        <SessionSummaryView {...summaryProps} />
      </MemoryRouter>,
    )
    expect(enView.container.textContent).toContain('3 bodyweight reps')
    expect(enView.container.textContent).not.toContain('session.repsPesoCorporal')
  })
})
