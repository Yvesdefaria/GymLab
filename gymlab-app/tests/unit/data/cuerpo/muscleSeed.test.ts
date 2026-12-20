// Propósito: Invariantes de la semilla muscular (F153.6).
// Cubre: F153.6
// Invariantes de la semilla muscular (F153.6). Protegen los NÚMEROS: que todo slug exista,
// que no haya duplicados, que los pesos salgan del contrato 1.0 / 0.4 y que la semilla no
// contradiga al catálogo en el grupo del músculo principal.
//
// Las excepciones son un baseline explícito (ratchet): si aparece una nueva, el test falla
// y hay que decidirla, no dejarla pasar.
import { describe, expect, it } from 'vitest'
import { musclesOf } from '@/data/exerciseMuscles'
import { MUSCLE_SEED } from '@/data/seed/muscles/muscleSeed'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import {
  MUSCLE_SLUGS,
  SLUG_GROUP,
  resolveMuscles,
  type MuscleSlug,
} from '@/domain/muscleMap'

const catalog = [...seedExercises, ...seedExercisesExtra]

// Los 8 ejercicios cuyo único primario en el dataset es `neck`, que no es dibujable.
// Diferidos a la Fase 157 del PLAN.md.
const NECK_ONLY = [1150, 1335, 1336, 1414, 1415, 1446, 1605, 1627]
const NECK_STRENGTH = [1335, 1336, 1414, 1415, 1605]
const NECK_MOBILITY = [1150, 1446, 1627]

const entries = Object.entries(MUSCLE_SEED)

// Baseline ratchet: desacuerdos entre la semilla y el grupo del catálogo. Los 8 conocidos
// son abducciones/estiramientos que el catálogo archiva como `pierna` y el dataset como
// `abductors` → `gluteal`. La semilla es más fina: `volumeGroup` ya los overridea al glúteo
// (monster walk, elevaciones laterales de pierna). Se revisan en 153.4.
// 1403: el dataset declara `abdominals` para una extensión lumbar; el grupo es `espalda`
// y el `muscles` manual (`lower-back`) es la fuente de verdad (F157.4).
const KNOWN_GROUP_MISMATCHES = [1300, 1309, 1310, 1403, 1412, 1437, 1719, 1767, 1812]

describe('semilla muscular — forma', () => {
  it('solo usa slugs del vocabulario y no repite músculos', () => {
    const valid = new Set<string>(MUSCLE_SLUGS)
    for (const [id, seed] of entries) {
      for (const slug of [...seed.p, ...seed.s]) {
        expect(valid.has(slug), `${id}: slug inválido ${slug}`).toBe(true)
      }
      expect(new Set(seed.p).size, `${id}: primario duplicado`).toBe(seed.p.length)
      expect(new Set(seed.s).size, `${id}: secundario duplicado`).toBe(seed.s.length)
      const overlap = seed.s.filter((slug) => seed.p.includes(slug))
      expect(overlap, `${id}: ${overlap.join(',')} es primario y secundario`).toEqual([])
    }
  })

  it('no inventa más de 4 primarios ni más de 12 secundarios', () => {
    for (const [id, seed] of entries) {
      expect(seed.p.length, `${id}: demasiados primarios`).toBeLessThanOrEqual(4)
      expect(seed.s.length, `${id}: demasiados secundarios`).toBeLessThanOrEqual(12)
    }
  })

  it('la cascada devuelve 1.0 por primario y 0.4 por secundario', () => {
    for (const [id, seed] of entries) {
      if (seed.p.length === 0 && seed.s.length === 0) continue
      const { weights } = resolveMuscles({ muscleGroup: 'pecho' }, seed)
      for (const slug of seed.p) expect(weights[slug], `${id}: primario ${slug}`).toBe(1)
      for (const slug of seed.s) expect(weights[slug], `${id}: secundario ${slug}`).toBe(0.4)
    }
  })

  it('los únicos ejercicios sin primario son los 8 de `neck`', () => {
    const withoutPrimary = entries
      .filter(([, seed]) => seed.p.length === 0)
      .map(([id]) => Number(id))
      .sort((a, b) => a - b)
    expect(withoutPrimary).toEqual(NECK_ONLY)
  })

  it('no convierte `neck` en trapecio: fuerza cae al grupo y movilidad sigue excluida', () => {
    const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]))
    const backFallback = {
      weights: { 'upper-back': 0.5, 'lower-back': 0.5 },
      source: 'group',
    }

    for (const id of NECK_STRENGTH) {
      expect(MUSCLE_SEED[id]).toEqual({ p: [], s: [] })
      expect(musclesOf(byId.get(id)!)).toEqual(backFallback)
    }

    for (const id of NECK_MOBILITY) {
      expect(musclesOf(byId.get(id)!)).toEqual({ weights: {}, source: 'none' })
    }
  })

  it('mapea los abductores al único glúteo del mapa (F157.5)', () => {
    const abductorIds = [1300, 1309, 1310, 1412, 1437, 1719, 1767, 1812]

    expect(MUSCLE_SLUGS.filter((slug) => slug.includes('glute'))).toEqual(['gluteal'])
    expect(SLUG_GROUP.gluteal).toBe('gluteo')
    for (const id of abductorIds) {
      expect(MUSCLE_SEED[id].p, `abductor ${id}`).toContain('gluteal')
    }
  })
})

describe('semilla muscular — coherencia con el catálogo', () => {
  it('el primario cae en el grupo muscular del ejercicio, salvo los 8 abreviados', () => {
    const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]))
    const mismatches: number[] = []

    for (const [id, seed] of entries) {
      const exercise = byId.get(Number(id))
      if (!exercise || seed.p.length === 0) continue
      const groups = new Set(seed.p.map((slug: MuscleSlug) => SLUG_GROUP[slug]))
      if (!groups.has(exercise.muscleGroup)) mismatches.push(Number(id))
    }

    expect(mismatches.sort((a, b) => a - b)).toEqual(KNOWN_GROUP_MISMATCHES)
  })

  it('los ids de la semilla existen en el catálogo', () => {
    // Guarda de carga: si el import del catálogo falla, este test lo delata en vez de
    // pasar en vacío.
    expect(catalog.length).toBeGreaterThanOrEqual(870)
    const ids = new Set(catalog.map((exercise) => exercise.id))
    const orphans = entries.map(([id]) => Number(id)).filter((id) => !ids.has(id))
    expect(orphans).toEqual([])
  })
})
