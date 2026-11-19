// El catálogo que corre en la app es el JSON de public/catalog, no los .ts: si los
// `muscles` manuales de los extras no viajan ahí, el runtime sigue mostrando datos viejos.
// El invariante es paridad exacta TS ↔ JSON para todo extra con `muscles` (lotes 1 y 2).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOG_VERSION } from '@/data/catalogLoader'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'

const rows = JSON.parse(
  readFileSync(`public/catalog/exercises-${CATALOG_VERSION}.json`, 'utf8'),
) as { id: number; muscles?: Record<string, number> }[]

describe('catálogo runtime', () => {
  it('lleva exactamente los muscles manuales de los extras', () => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    const manual = seedExercisesExtra.filter((exercise) => exercise.muscles)

    expect(manual.length).toBeGreaterThanOrEqual(38)
    for (const exercise of manual) {
      expect(byId.get(exercise.id)?.muscles).toEqual(exercise.muscles)
    }
    expect(rows.filter((row) => row.muscles)).toHaveLength(manual.length)
  })

  it('pinnea las correcciones del lote 2', () => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    expect(byId.get(1203)?.muscles).toEqual({ gluteal: 1, hamstring: 0.4 })
    expect(byId.get(1642)?.muscles).toEqual({ gluteal: 1, hamstring: 0.4 })
    expect(byId.get(1171)?.muscles).toEqual({ chest: 1, deltoids: 0.4 })
    expect(byId.get(1553)?.muscles).toEqual({ deltoids: 1, 'upper-back': 0.4 })
    expect(byId.get(1602)?.muscles).toEqual({ 'lower-back': 1, gluteal: 0.4, hamstring: 0.4 })
    expect(byId.get(1033)?.muscles?.['biceps']).toBe(0.4)
  })

  it('pinnea las correcciones del lote 3 (oblicuos)', () => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    for (const id of [1055, 1109, 1117, 1576, 1583, 1623]) {
      expect(byId.get(id)?.muscles).toEqual({ obliques: 1, abs: 0.4 })
    }
  })
})
