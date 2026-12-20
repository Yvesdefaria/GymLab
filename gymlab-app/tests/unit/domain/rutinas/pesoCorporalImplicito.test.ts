// Propósito: Con filas reales del seed, declarar solo una máquina no debe dejar afuera los ejercicios de peso corporal (ocho de glúteo).
// Cubre: F116
// F116: con filas reales del seed, declarar solo una máquina no debe dejar afuera los
// ejercicios de peso corporal (ocho de glúteo). Antes el generador omitía glúteo.
import { describe, expect, it } from 'vitest'
import { EMPTY_FILTERS, filterExercises } from '@/hooks/useExerciseCatalog'
import { generateRoutinePlan } from '@/domain/routineResolution'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import type { Exercise } from '@/domain/types'

const all: Exercise[] = [...seedExercises, ...seedExercisesExtra]

const bySlug = (slug: string): Exercise => {
  const row = all.find((exercise) => exercise.slug === slug)
  if (!row) throw new Error(`fixture ausente: ${slug}`)
  return row
}

describe('F116 peso corporal implícito con filas reales', () => {
  it('disponibilidad [maquina] incluye el puente de glúteo (peso corporal)', () => {
    const puente = bySlug('butt-lift-bridge')
    expect(puente.muscleGroup).toBe('gluteo')
    const rows = filterExercises([puente], EMPTY_FILTERS, new Set(), ['maquina'])
    expect(rows.map((row) => row.id)).toEqual([puente.id])
  })

  it('el generador deja de omitir glúteo con solo una máquina declarada', () => {
    const plan = generateRoutinePlan(
      { level: 'principiante', objective: 'volumen', daysPerWeek: 3, equipment: ['maquina'] },
      all,
    )
    expect(plan.coverage.omittedGroups).not.toContain('gluteo')
    expect(plan.days).toHaveLength(3)
  })

  it('sigue exigiendo el equipo real: press inclinado no entra con mancuernas sin banco', () => {
    const banca = bySlug('press-inclinado-mancuernas')
    expect(banca.equipment).toContain('banco')
    const rows = filterExercises([banca], EMPTY_FILTERS, new Set(), ['mancuernas'])
    expect(rows).toHaveLength(0)
  })
})
