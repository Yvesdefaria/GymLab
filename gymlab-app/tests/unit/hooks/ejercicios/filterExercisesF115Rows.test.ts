// Propósito: Disponibilidad = subconjunto; consulta = exacta; 'otro' nunca es comodín.
// Cubre: F115
// F115: disponibilidad = subconjunto; consulta = exacta; 'otro' nunca es comodín.
// Filas reales del seed (no mocks): 1147 fitball, 1002 otro, 1061 trineo, 1801 banda.
import { describe, expect, it } from 'vitest'
import { EMPTY_FILTERS, filterExercises } from '@/hooks/useExerciseCatalog'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'

const byId = (id: number) => {
  const row = [...seedExercises, ...seedExercisesExtra].find((exercise) => exercise.id === id)
  if (!row) throw new Error(`fixture ausente: ${id}`)
  return row
}
const catalog = [byId(1147), byId(1002), byId(1061), byId(1801), byId(2), byId(3)]
const ids = (rows: { id: number }[]) => rows.map((row) => row.id).sort((a, b) => a - b)

describe('F115 disponibilidad con filas reales', () => {
  it('selected=[otro] no desbloquea ninguna fila reasignada', () => {
    expect(ids(filterExercises(catalog, EMPTY_FILTERS, new Set(), ['otro']))).toEqual([1002])
  })

  it('selected=[fitball] solo abre 1147', () => {
    expect(ids(filterExercises(catalog, EMPTY_FILTERS, new Set(), ['fitball']))).toEqual([1147])
  })

  it('disponibilidad vacía no filtra', () => {
    expect(filterExercises(catalog, EMPTY_FILTERS, new Set(), [])).toHaveLength(catalog.length)
  })

  it('requisito múltiple exige el subconjunto completo (id 2: mancuernas+banco)', () => {
    expect(filterExercises([byId(2)], EMPTY_FILTERS, new Set(), ['mancuernas'])).toHaveLength(0)
    expect(ids(filterExercises([byId(2)], EMPTY_FILTERS, new Set(), ['mancuernas', 'banco']))).toEqual([2])
  })

  it('equipmentQuery otro es literal, no comodín', () => {
    const filters = { ...EMPTY_FILTERS, equipmentQuery: 'otro' as const }
    expect(ids(filterExercises(catalog, filters, new Set()))).toEqual([1002])
  })
})
