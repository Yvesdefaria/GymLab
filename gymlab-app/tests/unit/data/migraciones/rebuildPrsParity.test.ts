// Propósito: La reconstrucción de PRs de migración/backup/merge usa el mismo predicado de serie de trabajo y tope de reps que la detección en vivo: ambos caminos producen los mismos PRs.
// Cubre: Fase 160 T2 (S5)
import { describe, expect, it } from 'vitest'
import { rebuildPrsAndVolumes } from '@/data/migrations/rebuildPrsAndVolumes'
import { MAX_E1RM_REPS, bestPRsFromSets } from '@/domain/prs'
import type { PRRow, WorkoutSet } from '@/domain/types'

const base = (over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 1,
  workoutId: 1,
  exerciseId: 7,
  setNumber: 1,
  weightKg: 100,
  reps: 5,
  completed: true,
  createdAt: '2026-10-20T18:05:00.000Z',
  ...over,
})

const shape = (prs: readonly Pick<PRRow, 'exerciseId' | 'reps' | 'weightKg' | 'date'>[]) =>
  prs
    .map(({ exerciseId, reps, weightKg, date }) => ({ exerciseId, reps, weightKg, date }))
    .sort((a, b) => a.exerciseId - b.exerciseId || a.reps - b.reps)

describe('paridad rebuildPrsAndVolumes ↔ bestPRsFromSets', () => {
  it('mismos PRs con calentamientos, incompletas, peso corporal, drop sets, cardio y reps por encima del cap', () => {
    const sets: WorkoutSet[] = [
      base({ id: 1, setNumber: 1, weightKg: 60, reps: 10, isWarmup: true }), // warmup
      base({ id: 2, setNumber: 2, weightKg: 0, reps: 12 }), // peso corporal
      base({ id: 3, setNumber: 3, weightKg: 100, reps: 5, completed: false }), // incompleta
      base({ id: 4, setNumber: 4, weightKg: 100, reps: 5 }), // trabajo
      base({ id: 5, setNumber: 5, weightKg: 90, reps: 5 }), // drop set mismo exercise/reps
      base({ id: 6, setNumber: 6, weightKg: 105, reps: 3 }),
      base({ id: 7, setNumber: 7, weightKg: 70, reps: MAX_E1RM_REPS }), // borde del cap
      base({ id: 8, setNumber: 8, weightKg: 65, reps: MAX_E1RM_REPS + 1 }), // encima del cap
      base({ id: 9, setNumber: 9, weightKg: 50, reps: 20 }), // > cap antiguo y actual
      base({ id: 10, setNumber: 1, exerciseId: 9, weightKg: 0, reps: 0, durationSeconds: 600 }), // cardio
      base({ id: 11, workoutId: 2, weightKg: 80, reps: 8 }),
    ]

    const rebuilt = rebuildPrsAndVolumes(sets)
    const live = bestPRsFromSets(sets)

    expect(shape(rebuilt.prs)).toEqual(shape(live))
    // El cap y el filtro de trabajo se aplican igual en ambos caminos.
    expect(new Set(rebuilt.prs.map((pr) => `${pr.exerciseId}:${pr.reps}`))).toEqual(
      new Set(['7:3', '7:5', '7:8', '7:12'])
    )
    expect(rebuilt.prs.every((pr) => pr.reps <= MAX_E1RM_REPS)).toBe(true)
    // El volumen sí incluye las series de trabajo por encima del cap, nunca warmups,
    // incompletas, peso corporal ni cardio.
    expect(rebuilt.volumeByWorkout.get(1)).toBe(3950)
    expect(rebuilt.volumeByWorkout.get(2)).toBe(640)
  })

  it('una serie con 0 < reps < 1 no genera PR en ninguno de los dos caminos', () => {
    const sets = [
      base({ id: 1, weightKg: 80, reps: 0.5 }),
      base({ id: 2, exerciseId: 8, weightKg: 80, reps: 1 }),
    ]

    const rebuilt = rebuildPrsAndVolumes(sets)
    const live = bestPRsFromSets(sets)

    expect(shape(rebuilt.prs)).toEqual(shape(live))
    expect(rebuilt.prs.some((pr) => pr.reps < 1)).toBe(false)
    // Para volumen sigue siendo una serie de trabajo (peso y reps positivas).
    expect(rebuilt.volumeByWorkout.get(1)).toBe(120)
  })
})
