// Propósito: Invariantes de los `muscles` manuales (lotes 1 y 2, F153.4/F153.7): vocabulario del mapa, pesos del contrato y los casos que la auditoría corrigió.
// Cubre: F153.4/F153.7
// Invariantes de los `muscles` manuales (lotes 1 y 2, F153.4/F153.7): vocabulario del
// mapa, pesos del contrato y los casos que la auditoría corrigió. El mínimo es un
// ratchet: los lotes siguientes solo pueden sumar.
import { describe, expect, it } from 'vitest'
import { musclesOf } from '@/data/exerciseMuscles'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'

const catalog = [...seedExercises, ...seedExercisesExtra]
const manual = catalog.filter((e) => e.muscles)

describe('muscles manuales del catálogo', () => {
  it('todo `muscles` usa slugs válidos y pesos del contrato', () => {
    expect(manual.length).toBeGreaterThanOrEqual(91)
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

  it('pinnea las correcciones del lote 3 (oblicuos)', () => {
    const of = (id: number) => catalog.find((e) => e.id === id)?.muscles
    expect(of(1055)).toEqual({ obliques: 1, abs: 0.4 })
    expect(of(1109)).toEqual({ obliques: 1, abs: 0.4 })
    expect(of(1117)).toEqual({ obliques: 1, abs: 0.4 })
    expect(of(1576)).toEqual({ obliques: 1, abs: 0.4 })
    expect(of(1583)).toEqual({ obliques: 1, abs: 0.4 })
    expect(of(1623)).toEqual({ obliques: 1, abs: 0.4 })
  })

  it('pinnea el criterio de oblicuos y sus casos de frontera (F157.3)', () => {
    const of = (id: number) => catalog.find((e) => e.id === id)?.muscles
    const direct = [1055, 1088, 1109, 1117, 1188, 1228, 1367, 1432, 1448, 1449, 1454, 1508, 1576, 1583, 1623, 1796]
    for (const id of direct) expect(of(id), `oblicuo directo ${id}`).toEqual({ obliques: 1, abs: 0.4 })

    // Flexión sagital o combinada: el recto manda y el oblicuo solo asiste.
    expect(of(1006)).toEqual({ abs: 1, obliques: 0.4, 'hip-flexors': 0.4 })
    expect(of(1169)).toEqual({ abs: 1, obliques: 0.4 })
    expect(of(1579)).toEqual({ abs: 1, obliques: 0.4, 'hip-flexors': 0.4 })

    const plainCrunch = catalog.find((e) => e.id === 1176)!
    expect(musclesOf(plainCrunch).weights.obliques).toBeUndefined()
  })

  // Aprobadas tras el pase ciego de F153.5: contradicciones internas, no inferencias.
  it('pinnea las correcciones aprobadas del pase ciego (F153.10)', () => {
    const of = (id: number) => catalog.find((e) => e.id === id)?.muscles
    expect(of(1006)).toEqual({ abs: 1, obliques: 0.4, 'hip-flexors': 0.4 })
    expect(of(1344)).toEqual({ quadriceps: 1, calves: 0.4, gluteal: 0.4, hamstring: 0.4 })
  })

  it('pinnea el primario de flexores de cadera aprobado para 1302 (F153.8)', () => {
    const of = (id: number) => catalog.find((e) => e.id === id)?.muscles
    expect(of(1302)).toEqual({ 'hip-flexors': 1 })
  })

  // F157.4: el dataset declaraba `abs` para una extensión lumbar; el override manda.
  it('pinnea las correcciones del dataset (F157.4)', () => {
    const of = (id: number) => catalog.find((e) => e.id === id)?.muscles
    expect(of(1403)).toEqual({ 'lower-back': 1 })
    expect(of(1104)).toEqual({ adductors: 1 })
  })

  it('pinnea las correcciones del lote 2', () => {
    const of = (id: number) => catalog.find((e) => e.id === id)?.muscles
    expect(of(1203)).toEqual({ gluteal: 1, hamstring: 0.4 })
    expect(of(1642)).toEqual({ gluteal: 1, hamstring: 0.4 })
    expect(of(1171)).toEqual({ chest: 1, deltoids: 0.4 })
    expect(of(1553)).toEqual({ deltoids: 1, 'upper-back': 0.4 })
    expect(of(1554)).toEqual({ deltoids: 1, 'upper-back': 0.4 })
    expect(of(1558)).toEqual({ deltoids: 1, 'upper-back': 0.4 })
    expect(of(1501)).toEqual({ 'lower-back': 1, gluteal: 0.4 })
    expect(of(1602)).toEqual({ 'lower-back': 1, gluteal: 0.4, hamstring: 0.4 })
    expect(of(1033)).toEqual({ 'upper-back': 1, biceps: 0.4, forearm: 0.4, abs: 0.4 })
    expect(of(1240)).toEqual({ 'upper-back': 1, trapezius: 0.4, biceps: 0.4 })
    expect(of(1389)).toEqual({ 'upper-back': 1, biceps: 0.4, deltoids: 0.4 })
  })
})
