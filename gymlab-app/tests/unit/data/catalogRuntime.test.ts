// El catálogo que corre en la app es el JSON de public/catalog, no los .ts: si los
// `muscles` manuales de los extras no viajan ahí, el runtime sigue mostrando datos viejos.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOG_VERSION } from '@/data/catalogLoader'

const rows = JSON.parse(
  readFileSync(`public/catalog/exercises-${CATALOG_VERSION}.json`, 'utf8'),
) as { id: number; muscles?: Record<string, number> }[]

describe('catálogo runtime', () => {
  it('lleva los muscles manuales del lote 1 en los 11 extras', () => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    expect(byId.get(1104)?.muscles).toEqual({ adductors: 1 })
    expect(byId.get(1540)?.muscles).toEqual({
      'lower-back': 1,
      'upper-back': 0.4,
      trapezius: 0.4,
      gluteal: 0.4,
      hamstring: 0.4,
      forearm: 0.4,
    })
    expect(rows.filter((row) => row.muscles).length).toBe(11)
  })
})
