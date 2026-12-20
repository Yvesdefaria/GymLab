// Propósito: Estiramientos y SMR (F157.6): el caso 1587 viene del dataset como `stretching`.
// Cubre: F157.6
// Estiramientos y SMR (F157.6): el caso 1587 viene del dataset como `stretching`.
import { describe, expect, it } from 'vitest'
import { isStretchExercise } from '@/domain/muscleMap'

describe('isStretchExercise — caso 1587 (F157.6)', () => {
  it('trata como estiramiento el ejercicio que el dataset marca como stretching', () => {
    expect(isStretchExercise({ id: 1587, name: 'Bíceps sentado' })).toBe(true)
    expect(isStretchExercise({ id: 43, name: 'Press de banca' })).toBe(false)
  })

  it('trata como estiramiento los dos flexores de cadera que el dataset marca así', () => {
    expect(isStretchExercise({ id: 1371, name: 'Flexor de cadera de rodillas' })).toBe(true)
    expect(isStretchExercise({ id: 1720, name: 'Flexores de cadera de pie' })).toBe(true)
  })
})
