// Propósito: Cascada de resolución muscular: manual → semilla → zonas → grupo.
// Cubre: mapa muscular anatomico de 18 musculos
// Cascada de resolución muscular: manual → semilla → zonas → grupo.
// Lo que importa acá es el número: pesos del contrato (1 / 0.4 / 0) y que ningún
// ejercicio quede sin reparto.
import { describe, expect, it } from 'vitest'
import {
  MUSCLE_GROUP_SLUGS,
  MUSCLE_SLUGS,
  SLUG_GROUP,
  isStretchExercise,
  muscleCoverage,
  resolveMuscles,
} from '@/domain/muscleMap'
import { MUSCLE_SEED } from '@/data/seed/muscles/muscleSeed'
import { MUSCLE_GROUPS } from '@/domain/catalog'

const sum = (weights: Record<string, number>) =>
  Object.values(weights).reduce((total, value) => total + value, 0)

describe('resolveMuscles', () => {
  it('el mapa manual gana sobre la semilla y conserva los ceros explícitos', () => {
    const result = resolveMuscles(
      { muscleGroup: 'espalda', muscles: { 'upper-back': 1, biceps: 0.4, triceps: 0 } },
      { p: ['chest'], s: [] },
    )
    expect(result.source).toBe('manual')
    expect(result.weights).toEqual({ 'upper-back': 1, biceps: 0.4, triceps: 0 })
  })

  it('la semilla aplica 1.0 al primario y 0.4 al secundario', () => {
    const result = resolveMuscles(
      { muscleGroup: 'pecho' },
      { p: ['chest'], s: ['deltoids', 'triceps'] },
    )
    expect(result.source).toBe('seed')
    expect(result.weights).toEqual({ chest: 1, deltoids: 0.4, triceps: 0.4 })
  })

  it('un secundario que también es primario no se cuenta dos veces', () => {
    const result = resolveMuscles(
      { muscleGroup: 'gluteo' },
      { p: ['gluteal'], s: ['gluteal', 'hamstring'] },
    )
    expect(result.weights).toEqual({ gluteal: 1, hamstring: 0.4 })
  })

  it('las zonas reparten 1.0 entre los músculos distintos', () => {
    const result = resolveMuscles({
      muscleGroup: 'pierna',
      muscleZones: ['pierna:cuadriceps', 'pierna:femoral', 'gluteo:mayor'],
    })
    expect(result.source).toBe('zones')
    expect(Object.keys(result.weights).sort()).toEqual(['gluteal', 'hamstring', 'quadriceps'])
    expect(sum(result.weights as Record<string, number>)).toBeCloseTo(1, 10)
  })

  it('dos zonas del mismo músculo no duplican el peso', () => {
    const result = resolveMuscles({
      muscleGroup: 'pecho',
      muscleZones: ['pecho:superior', 'pecho:medio'],
    })
    expect(result.weights).toEqual({ chest: 1 })
  })

  it('el grupo es el último recurso y reparte 1.0 sin multiplicar el volumen', () => {
    const result = resolveMuscles({ muscleGroup: 'pierna' })
    expect(result.source).toBe('group')
    expect(Object.keys(result.weights).sort()).toEqual(
      ['adductors', 'calves', 'hamstring', 'quadriceps'],
    )
    expect(sum(result.weights as Record<string, number>)).toBeCloseTo(1, 10)
  })

  it('los 823 ejercicios con semilla resuelven a al menos un músculo', () => {
    const sources = { seed: 0, group: 0 }
    const resolved = Object.entries(MUSCLE_SEED).map(([, seed]) =>
      resolveMuscles({ muscleGroup: 'pecho' }, seed),
    )
    expect(resolved).toHaveLength(823)
    for (const entry of resolved) {
      expect(Object.keys(entry.weights).length).toBeGreaterThan(0)
      sources[entry.source as 'seed' | 'group'] += 1
    }
    // 7 ejercicios quedan sin semilla útil (su único primario es `neck`, no dibujable) y
    // caen al grupo; los otros 816 —uno de ellos con solo secundarios— resuelven por semilla.
    expect(sources).toEqual({ seed: 816, group: 7 })
  })
})

describe('muscleCoverage', () => {
  it('cuenta precisos sobre el total', () => {
    expect(muscleCoverage(['seed', 'seed', 'manual', 'zones', 'group'])).toEqual({
      total: 5,
      precise: 3,
      manual: 1,
      seed: 2,
      zones: 1,
      group: 1,
      pct: 60,
    })
  })

  it('sin ejercicios no divide por cero', () => {
    expect(muscleCoverage([])).toMatchObject({ total: 0, precise: 0, pct: 0 })
  })
})

describe('vocabulario', () => {
  it('los 18 músculos tienen grupo y los 10 grupos tienen al menos un músculo', () => {
    expect(MUSCLE_SLUGS).toHaveLength(18)
    expect(Object.keys(SLUG_GROUP)).toHaveLength(18)
    for (const slug of MUSCLE_SLUGS) expect(SLUG_GROUP[slug]).toBeTruthy()
    for (const group of MUSCLE_GROUPS) {
      expect(MUSCLE_GROUP_SLUGS[group].length).toBeGreaterThan(0)
    }
  })

  it('los tres huérfanos existen y caen en un grupo válido', () => {
    for (const slug of ['serratus', 'hip-flexors', 'tibialis'] as const) {
      expect(MUSCLE_SLUGS).toContain(slug)
      expect(MUSCLE_GROUPS).toContain(SLUG_GROUP[slug])
    }
  })
})

describe('isStretchExercise (F157.6)', () => {
  it('reconoce estiramientos y SMR por nombre', () => {
    for (const name of [
      'Estiramiento de pecho detrás de la cabeza',
      'Chest Stretch',
      'Hamstring-SMR',
      'Foam Roller',
      'Pecho estiramiento dinámico',
    ]) {
      expect(isStretchExercise({ name })).toBe(true)
    }
  })

  it('no confunde ejercicios reales con estiramientos', () => {
    for (const name of [
      'Rodillo abdominal con barra',
      'Molinos con kettlebell',
      'Press de banca',
      'Curl femoral sentado',
    ]) {
      expect(isStretchExercise({ name })).toBe(false)
    }
  })
})
