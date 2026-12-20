// Propósito: Motor de fatiga por músculo (F154): dosis con decaimiento, tope por sesión y saturación.
// Cubre: F154
// Motor de fatiga por músculo (F154): dosis con decaimiento, tope por sesión y saturación.
// Lo que se prueba acá es el número: que 8 series valgan 1.0, que el tope frene la suma,
// que cada músculo decaiga con su vida media y que «nunca entrenado» no sea «recuperado».
import { describe, expect, it } from 'vitest'
import {
  FATIGUE_MAX_SETS_PER_SESSION,
  FATIGUE_SETS_PER_UNIT,
  fatigueByMuscle,
  fatigueColorClass,
  fatigueHalfLifeHours,
  groupLevelsFromMuscles,
  muscleFatigueLevelOf,
} from '@/domain/muscleFatigue'
import type { Workout } from '@/domain/types'

const NOW = new Date('2026-11-16T12:00:00.000Z')

const workout = (id: number, hoursAgo: number): Workout => ({
  id,
  startedAt: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString(),
  finishedAt: null,
  routineId: null,
  routineDayId: null,
  localDate: '2026-11-16',
  notes: '',
})

const setsOf = (workoutId: number, count: number, isWarmup = false) =>
  Array.from({ length: count }, () => ({ exerciseId: 1, workoutId, completed: true, isWarmup }))

const chest = { chest: 1 }

describe('fatigueByMuscle', () => {
  it('8 series efectivas en un músculo valen 1.0 de estímulo', () => {
    const result = fatigueByMuscle(setsOf(1, FATIGUE_SETS_PER_UNIT), new Map([[1, workout(1, 0)]]), () => chest, NOW)
    expect(result.chest).toBeCloseTo(1 - Math.exp(-1), 6)
  })

  it('el tope por sesión frena la suma de series', () => {
    const many = fatigueByMuscle(setsOf(1, 40), new Map([[1, workout(1, 0)]]), () => chest, NOW)
    const capped = fatigueByMuscle(
      setsOf(1, FATIGUE_MAX_SETS_PER_SESSION),
      new Map([[1, workout(1, 0)]]),
      () => chest,
      NOW,
    )
    expect(many.chest).toBeCloseTo(capped.chest as number, 10)
  })

  it('a una vida media de distancia el estímulo se reduce a la mitad', () => {
    const halfLife = fatigueHalfLifeHours('chest')
    const result = fatigueByMuscle(
      setsOf(1, FATIGUE_SETS_PER_UNIT),
      new Map([[1, workout(1, halfLife)]]),
      () => chest,
      NOW,
    )
    expect(result.chest).toBeCloseTo(1 - Math.exp(-0.5), 6)
  })

  it('las piernas decaen más lento que los brazos', () => {
    const after24h = (weights: Record<string, number>) =>
      fatigueByMuscle(setsOf(1, 8), new Map([[1, workout(1, 24)]]), () => weights, NOW)
    expect(after24h({ quadriceps: 1 }).quadriceps as number).toBeGreaterThan(
      after24h({ biceps: 1 }).biceps as number,
    )
  })

  it('un músculo nunca entrenado queda en null, no en 0', () => {
    const result = fatigueByMuscle([], new Map(), () => ({}), NOW)
    expect(result.chest).toBeNull()
    expect(result.tibialis).toBeNull()
  })

  it('ignora calentamientos y series sin completar', () => {
    const warmups = fatigueByMuscle(setsOf(1, 8, true), new Map([[1, workout(1, 0)]]), () => chest, NOW)
    expect(warmups.chest).toBeNull()
    const undone = fatigueByMuscle(
      [{ exerciseId: 1, workoutId: 1, completed: false }],
      new Map([[1, workout(1, 0)]]),
      () => chest,
      NOW,
    )
    expect(undone.chest).toBeNull()
  })

  it('acumula sesiones separadas aplicando el decaimiento entre ellas', () => {
    const result = fatigueByMuscle(
      [...setsOf(1, 8), ...setsOf(2, 8)],
      new Map([
        [1, workout(1, 30)],
        [2, workout(2, 0)],
      ]),
      () => chest,
      NOW,
    )
    // 1.0 decaído a la mitad (30 h de vida media) + 1.0 nuevo.
    expect(result.chest).toBeCloseTo(1 - Math.exp(-1.5), 6)
  })
})

describe('muscleFatigueLevelOf', () => {
  it('respeta los cortes de la leyenda y distingue «sin datos»', () => {
    expect(muscleFatigueLevelOf(null)).toBeNull()
    expect(muscleFatigueLevelOf(0)).toBe('fresh')
    expect(muscleFatigueLevelOf(0.15)).toBe('warm')
    expect(muscleFatigueLevelOf(0.4)).toBe('fatigued')
    expect(muscleFatigueLevelOf(0.55)).toBe('sore')
  })
})

describe('groupLevelsFromMuscles', () => {
  it('el grupo vale lo que su músculo más fatigado', () => {
    expect(groupLevelsFromMuscles({ chest: 'fresh', 'upper-back': 'sore', 'lower-back': 'warm' })).toEqual({
      pecho: 'fresh',
      espalda: 'sore',
    })
  })

  it('sin músculos con dato no inventa grupos', () => {
    expect(groupLevelsFromMuscles({})).toEqual({})
  })
})

describe('fatigueColorClass', () => {
  it('la intensidad del relleno nunca contradice la severidad', () => {
    // En crimson `gold` y `danger` son el mismo rojo: si el alfa de `sore` no supera al de
    // `fatigued`, el estado más grave se ve más leve y la rampa se invierte.
    const alpha = (level: keyof typeof fatigueColorClass) =>
      Number(fatigueColorClass[level].split('/')[1])
    expect(alpha('fresh')).toBeLessThanOrEqual(alpha('warm'))
    expect(alpha('warm')).toBeLessThan(alpha('fatigued'))
    expect(alpha('fatigued')).toBeLessThan(alpha('sore'))
  })
})
