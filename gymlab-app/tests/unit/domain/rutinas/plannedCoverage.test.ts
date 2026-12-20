// Propósito: Cobertura planeada de una rutina (F155.1): series directas y asistencia por músculo, sumando todos los días del borrador.
// Cubre: F155.1
// Cobertura planeada de una rutina (F155.1): series directas y asistencia por músculo,
// sumando todos los días del borrador. Puro: recibe los pesos, no sabe de Dexie ni de UI.
import { describe, expect, it } from 'vitest'
import { MAIN_MUSCLES, SECONDARY_MUSCLES, plannedMuscleSets } from '@/domain/plannedCoverage'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'

const weights: Record<number, Partial<Record<MuscleSlug, number>>> = {
  1: { chest: 1, deltoids: 0.4, triceps: 0.4 },
  2: { quadriceps: 1, gluteal: 0.4 },
}

describe('plannedMuscleSets', () => {
  it('suma series directas y asistencia por músculo', () => {
    const r = plannedMuscleSets([{ exerciseId: 1, targetSets: 4 }], (id) => weights[id] ?? {})
    expect(r.direct.chest).toBe(4)
    expect(r.direct.deltoids).toBe(0)
    expect(r.assistance.deltoids).toBeCloseTo(1.6, 6)
    expect(r.assistance.triceps).toBeCloseTo(1.6, 6)
  })

  it('suma todos los días y todos los ítems', () => {
    const r = plannedMuscleSets(
      [
        { exerciseId: 1, targetSets: 4 },
        { exerciseId: 1, targetSets: 2 },
        { exerciseId: 2, targetSets: 3 },
      ],
      (id) => weights[id] ?? {},
    )
    expect(r.direct.chest).toBe(6)
    expect(r.direct.quadriceps).toBe(3)
    expect(r.assistance.gluteal).toBeCloseTo(1.2, 6)
  })

  it('ignora ejercicios desconocidos y series no positivas', () => {
    const r = plannedMuscleSets(
      [
        { exerciseId: 99, targetSets: 5 },
        { exerciseId: 1, targetSets: 0 },
        { exerciseId: 1, targetSets: -2 },
      ],
      (id) => weights[id] ?? {},
    )
    expect(Object.values(r.direct).every((v) => v === 0)).toBe(true)
    expect(Object.values(r.assistance).every((v) => v === 0)).toBe(true)
  })

  it('inicializa los 18 slugs y separa los 10 grandes de los 8 secundarios', () => {
    const r = plannedMuscleSets([], () => ({}))
    expect(Object.keys(r.direct).sort()).toEqual([...MUSCLE_SLUGS].sort())
    expect(Object.keys(r.assistance).sort()).toEqual([...MUSCLE_SLUGS].sort())
    expect(MAIN_MUSCLES).toHaveLength(10)
    expect(SECONDARY_MUSCLES).toHaveLength(8)
    expect([...MAIN_MUSCLES, ...SECONDARY_MUSCLES].sort()).toEqual([...MUSCLE_SLUGS].sort())
  })
})
