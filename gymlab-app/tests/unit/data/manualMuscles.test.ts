// Invariantes de los `muscles` manuales del lote 1 (F153.4): vocabulario del mapa, pesos del
// contrato y los casos que la auditoría corrigió. El mínimo de 59 es un ratchet: los lotes
// siguientes (153.7) solo pueden sumar.
import { describe, expect, it } from 'vitest'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'

const catalog = [...seedExercises, ...seedExercisesExtra]
const manual = catalog.filter((e) => e.muscles)

describe('muscles manuales del catálogo', () => {
  it('todo `muscles` usa slugs válidos y pesos del contrato', () => {
    expect(manual.length).toBeGreaterThanOrEqual(61)
    for (const ex of manual) {
      const entries = Object.entries(ex.muscles!)
      expect(entries.length).toBeGreaterThan(0)
      for (const [slug, weight] of entries) {
        expect(MUSCLE_SLUGS).toContain(slug as MuscleSlug)
        expect([0, 0.4, 1]).toContain(weight)
      }
      expect(entries.some(([, w]) => w > 0)).toBe(true)
    }
  })

  it('pinnea las correcciones de la auditoría', () => {
    const of = (id: number) => catalog.find((e) => e.id === id)?.muscles
    expect(of(1104)).toEqual({ adductors: 1 })
    expect(of(1152)?.quadriceps).toBe(1)
    expect(of(1152)?.hamstring).toBe(0.4)
    expect(of(1540)?.['lower-back']).toBe(1)
    expect(of(43)).toEqual({ chest: 1, 'upper-back': 0.4, triceps: 0.4 })
    expect(of(52)).toEqual({ obliques: 1, abs: 0.4, gluteal: 0.4 })
    expect(of(50)).toEqual({ deltoids: 1, trapezius: 0.4 })
    expect(of(51)).toEqual({ triceps: 1 })
    expect(of(1587)).toBeUndefined()
  })
})
