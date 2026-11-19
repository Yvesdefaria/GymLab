// Estiramientos y SMR (F157.6): el caso 1587 viene del dataset como `stretching`.
import { describe, expect, it } from 'vitest'
import { isStretchExercise } from '@/domain/muscleMap'

describe('isStretchExercise — caso 1587 (F157.6)', () => {
  it('trata como estiramiento el ejercicio que el dataset marca como stretching', () => {
    expect(isStretchExercise({ id: 1587, name: 'Bíceps sentado' })).toBe(true)
    expect(isStretchExercise({ id: 43, name: 'Press de banca' })).toBe(false)
  })
})
