// Propósito: Conteos del explorador de músculos (F155.2): cuántos ejercicios tienen a cada slug como objetivo principal (peso 1) y cuántos solo lo trabajan de asistencia (0 < w < 1).
// Cubre: F155.2
// Conteos del explorador de músculos (F155.2): cuántos ejercicios tienen a cada slug
// como objetivo principal (peso 1) y cuántos solo lo trabajan de asistencia (0 < w < 1).
import { describe, expect, it } from 'vitest'
import { countMuscles } from '@/domain/muscleExplorer'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'

const weights: Record<number, Partial<Record<MuscleSlug, number>>> = {
  1: { chest: 1, deltoids: 0.4 },
  2: { chest: 0.4, triceps: 1 },
  3: { quadriceps: 1, chest: 0 },
}

describe('countMuscles', () => {
  it('cuenta principal y también trabaja por músculo', () => {
    const counts = countMuscles([{ id: 1 }, { id: 2 }], (id) => weights[id] ?? {})
    expect(counts.chest).toEqual({ primary: 1, secondary: 1 })
    expect(counts.deltoids).toEqual({ primary: 0, secondary: 1 })
    expect(counts.triceps).toEqual({ primary: 1, secondary: 0 })
  })

  it('ignora pesos 0 y ejercicios sin datos', () => {
    const counts = countMuscles([{ id: 3 }, { id: 99 }], (id) => weights[id] ?? {})
    expect(counts.chest).toEqual({ primary: 0, secondary: 0 })
    expect(counts.quadriceps).toEqual({ primary: 1, secondary: 0 })
  })

  it('inicializa los 18 slugs', () => {
    const counts = countMuscles([], () => ({}))
    expect(Object.keys(counts).sort()).toEqual([...MUSCLE_SLUGS].sort())
    expect(counts.tibialis).toEqual({ primary: 0, secondary: 0 })
  })
})
