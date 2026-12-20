// @vitest-environment jsdom
// Propósito: El detalle read-only conserva el estado accesible y usa Lucide, no el glifo ✓.
// Cubre: F94
// F94 — el detalle read-only conserva el estado accesible y usa Lucide, no el glifo ✓.
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import '@/i18n'
import { WorkoutExerciseBlock } from '@/components/workout/WorkoutExerciseBlock'

afterEach(cleanup)

const set = (completed: boolean) => ({
  id: completed ? 1 : 2,
  setNumber: completed ? 1 : 2,
  weightKg: 80,
  reps: 5,
  completed,
})

const renderBlock = (completed: boolean) =>
  render(
    <WorkoutExerciseBlock
      name="Sentadilla"
      sets={[set(completed)]}
      units="kg"
      isCardio={false}
    />,
  )

describe('WorkoutExerciseBlock (F94)', () => {
  it('usa Lucide Check para la serie completada y conserva su aria-label', () => {
    const { container } = renderBlock(true)
    const done = container.querySelector('span[aria-label="Completada"]')

    expect(done).not.toBeNull()
    expect(done?.querySelector('svg.lucide-check')).not.toBeNull()
    expect(done?.textContent).not.toContain('✓')
  })

  it('mantiene el estado sin completar sin icono de check', () => {
    const { container } = renderBlock(false)
    const pending = container.querySelector('span[aria-label="Sin completar"]')

    expect(pending).not.toBeNull()
    expect(pending?.querySelector('svg.lucide-check')).toBeNull()
    expect(pending?.textContent).toContain('–')
  })
})
