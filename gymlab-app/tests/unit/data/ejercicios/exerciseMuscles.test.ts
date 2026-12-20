// Propósito: El snapshot congelado gana sobre el catálogo, los entrenos viejos sin snapshot resuelven en vivo y los estiramientos/SMR quedan vacíos incluso con un snapshot que les haya congelado músculos.
// Cubre: F152.7
// F152.7 (absorbe 157.7): el snapshot congelado gana sobre el catálogo, los entrenos
// viejos sin snapshot resuelven en vivo y los estiramientos/SMR quedan vacíos incluso
// con un snapshot que les haya congelado músculos. Sin migración ni datos de usuario.
import { describe, expect, it } from 'vitest'
import { musclesForWorkoutExercise, musclesOf } from '@/data/exerciseMuscles'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import { isStretchExercise } from '@/domain/muscleMap'

const catalog = [...seedExercises, ...seedExercisesExtra]
const byId = (id: number) => catalog.find((exercise) => exercise.id === id)!

describe('musclesForWorkoutExercise', () => {
  it('el snapshot congelado gana sobre el catálogo actual', () => {
    const exercise = { id: 1, name: 'Press', muscleGroup: 'pecho' as const, muscles: { chest: 1 } }
    const snapshot = { 1: { chest: 1, 'lower-back': 0.4 } }
    expect(musclesForWorkoutExercise(snapshot, exercise)).toEqual(snapshot[1])
  })

  it('sin snapshot resuelve con el catálogo actual', () => {
    const exercise = {
      id: 1,
      name: 'Press',
      muscleGroup: 'pecho' as const,
      muscles: { chest: 1, triceps: 0.4 },
    }
    expect(musclesForWorkoutExercise(undefined, exercise)).toEqual({ chest: 1, triceps: 0.4 })
    expect(musclesForWorkoutExercise({}, exercise)).toEqual({ chest: 1, triceps: 0.4 })
  })

  it('un entreno viejo sin snapshot resuelve contra el catálogo de hoy', () => {
    const bench = byId(1)
    expect(musclesForWorkoutExercise(undefined, bench)).toEqual(musclesOf(bench).weights)
  })

  it('un estiramiento devuelve {} aunque el snapshot tenga músculos (1587)', () => {
    const biceps = byId(1587)
    expect(musclesForWorkoutExercise({ 1587: { biceps: 1 } }, biceps)).toEqual({})
    expect(musclesOf(biceps).weights).toEqual({})
  })

  it('un estiramiento reconocido por nombre también queda vacío', () => {
    const stretch = {
      id: 9999,
      name: 'Estiramiento de isquios',
      muscleGroup: 'pierna' as const,
      muscles: { hamstring: 1 },
    }
    expect(isStretchExercise(stretch)).toBe(true)
    expect(musclesForWorkoutExercise({ 9999: { hamstring: 1 } }, stretch)).toEqual({})
  })

  it('los estiramientos de flexor de cadera canónicos no cuentan en snapshots históricos', () => {
    for (const id of [1371, 1720]) {
      const exercise = byId(id)
      expect(musclesForWorkoutExercise({ [id]: { quadriceps: 1 } }, exercise)).toEqual({})
      expect(musclesOf(exercise).weights).toEqual({})
    }
  })

  it('un ejercicio real con nombre parecido conserva su resolución', () => {
    const roller = byId(1039)
    expect(roller.name).toBe('Rodillo abdominal con barra')
    expect(musclesOf(roller).weights['abs']).toBe(1)
    const snapshot = { 1039: { abs: 1, 'lower-back': 0.4 } }
    expect(musclesForWorkoutExercise(snapshot, roller)).toEqual(snapshot[1039])
  })
})
