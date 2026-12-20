// Propósito: El catálogo que corre en la app es el JSON de public/catalog, no los .ts: si los `muscles` manuales de los extras no viajan ahí, el runtime sigue mostrando datos viejos.
// Cubre: F155.2
// El catálogo que corre en la app es el JSON de public/catalog, no los .ts: si los
// `muscles` manuales de los extras no viajan ahí, el runtime sigue mostrando datos viejos.
// El invariante es paridad exacta TS ↔ JSON para todo extra con `muscles` (lotes 1 y 2).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOG_VERSION } from '@/data/catalogLoader'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import { CATALOG_NAME_OVERRIDES, applyCatalogNames } from '@/data/seed/translations'
import { musclesOf } from '@/data/exerciseMuscles'
import { withCategory } from '@/domain/exerciseCategory'
import { isStretchExercise, muscleCoverage } from '@/domain/muscleMap'
import type { Exercise } from '@/domain/types'

const rows = JSON.parse(
  readFileSync(`public/catalog/exercises-${CATALOG_VERSION}.json`, 'utf8'),
) as {
  id: number
  name?: string
  instructions?: string
  muscleGroup?: string
  muscles?: Record<string, number>
  equipment?: string[]
}[]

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

  it('lleva la asignación aprobada de flexores de cadera en el runtime (F153.8)', () => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    expect(byId.get(1302)?.muscles).toEqual({ 'hip-flexors': 1 })
  })

  it('pinnea las correcciones del dataset (F157.4)', () => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    expect(byId.get(1098)?.name).toBe('Plancha en pico')
    expect(byId.get(1403)?.name).toBe('Extensión lumbar boca abajo')
    expect(byId.get(1403)?.muscleGroup).toBe('espalda')
    expect(byId.get(1403)?.muscles).toEqual({ 'lower-back': 1 })
    expect(byId.get(1104)?.instructions).toContain('aductores')
    expect(byId.get(1767)?.instructions).toContain('abducción')
    expect(byId.get(1573)?.instructions).toContain('ergómetro')
    expect(byId.get(1742)?.instructions).toContain('cajón')
  })

  it('no confunde abductor con aductor en los nombres (F157.4)', () => {
    expect(CATALOG_NAME_OVERRIDES['thigh-abductor']).toBe('Abductor de muslo')
    expect(CATALOG_NAME_OVERRIDES['thigh-adductor']).toBe('Aductor de muslo')
  })

  // F153.9/F157.6: nombres traducidos e IDs canónicos explícitos definen los excluidos.
  it('fija el total, los estiramientos y la cobertura del runtime', () => {
    const runtime = [...seedExercises, ...rows].map((row) =>
      applyCatalogNames(withCategory(row as unknown as Exercise)),
    )
    const stretches = runtime.filter((exercise) => isStretchExercise(exercise))
    const denominator = runtime.filter((exercise) => !isStretchExercise(exercise))
    const coverage = muscleCoverage(denominator.map((exercise) => musclesOf(exercise).source))

    expect(runtime).toHaveLength(873)
    expect(stretches).toHaveLength(68)
    expect(denominator).toHaveLength(805)
    expect(coverage).toMatchObject({ total: 805, precise: 800, manual: 91, seed: 709, group: 5 })
    for (const id of [1371, 1406, 1720]) {
      expect(stretches.some((exercise) => exercise.id === id)).toBe(true)
    }
  })

  it('lleva exactamente el equipment de los extras (F115)', () => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    for (const exercise of seedExercisesExtra) {
      expect(byId.get(exercise.id)?.equipment).toEqual(exercise.equipment)
    }
  })

  it('fija los tokens aprobados de F115', () => {
    const count = (token: string) =>
      rows.filter((row) => row.equipment?.includes(token)).length

    expect(count('fitball')).toBe(5)
    expect(count('balón medicinal')).toBe(5)
    expect(count('trineo')).toBe(8)
    expect(count('disco')).toBe(7)
    expect(count('banda')).toBe(23)
    expect(count('otro')).toBe(209)
  })

  it('incluye el equipo real de los ejercicios etiquetados como peso corporal', () => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    const expected: Record<number, string[]> = {
      1064: ['peso corporal', 'banco'],
      1149: ['peso corporal', 'barra de dominadas'],
      1196: ['peso corporal', 'barras paralelas'],
      1252: ['peso corporal', 'banco'],
      1283: ['peso corporal', 'barra de dominadas'],
      1296: ['peso corporal', 'barra de dominadas'],
      1742: ['peso corporal', 'cajón'],
      1792: ['peso corporal', 'barra de dominadas'],
      1807: ['peso corporal', 'barra de dominadas'],
    }

    for (const [id, equipment] of Object.entries(expected)) {
      expect(byId.get(Number(id))?.equipment, `exercise ${id}`).toEqual(equipment)
    }
  })
})
