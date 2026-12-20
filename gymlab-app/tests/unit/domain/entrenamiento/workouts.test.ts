// Propósito: Tests de las utilidades de sesiones de entrenamiento (duración, fecha y volumen semanal).
// Cubre: sin fase registrada
// Tests de las utilidades de sesiones de entrenamiento (duración, fecha y volumen semanal).
import { describe, expect, it } from 'vitest'
import { workoutDate, workoutDurationMin, weeklyVolume } from '@/domain/workouts'

describe('workoutDurationMin', () => {
  it('devuelve null sin finishedAt', () => {
    expect(workoutDurationMin({ startedAt: '2024-01-01T10:00:00', finishedAt: null })).toBeNull()
  })

  it('calcula minutos redondeados', () => {
    expect(
      workoutDurationMin({
        startedAt: '2024-01-01T10:00:00',
        finishedAt: '2024-01-01T10:30:00',
      })
    ).toBe(30)
  })

  it('redondea y aplica mínimo 1 min', () => {
    expect(
      workoutDurationMin({
        startedAt: '2024-01-01T10:00:00',
        finishedAt: '2024-01-01T10:00:30',
      })
    ).toBe(1)
    expect(
      workoutDurationMin({
        startedAt: '2024-01-01T10:00:00',
        finishedAt: '2024-01-01T10:01:30',
      })
    ).toBe(2)
  })
})

describe('workoutDate', () => {
  it('prioriza localDate como mediodia local', () => {
    const d = workoutDate({ localDate: '2024-05-01', startedAt: '2024-05-01T08:00:00' })
    expect(d.getFullYear()).toBe(2024)
    expect(d.getMonth()).toBe(4)
    expect(d.getDate()).toBe(1)
    expect(d.getHours()).toBe(12)
  })

  it('cae a startedAt sin localDate', () => {
    const d = workoutDate({ localDate: undefined, startedAt: '2024-05-02T18:30:00' })
    expect(d.getTime()).toBe(new Date('2024-05-02T18:30:00').getTime())
  })
})

describe('weeklyVolume', () => {
  const now = new Date('2024-06-10T12:00:00') // lunes; semana calendario 06-10..06-16

  it('suma solo la semana calendario actual (lunes-domingo)', () => {
    const workouts = [
      { id: 1, localDate: '2024-06-10', startedAt: '2024-06-10T09:00:00', totalVolume: 1000 },
      { id: 2, localDate: '2024-06-12', startedAt: '2024-06-12T09:00:00', totalVolume: 2000 },
      { id: 3, localDate: '2024-06-09', startedAt: '2024-06-09T09:00:00', totalVolume: 4000 },
      { id: 4, localDate: '2024-06-16', startedAt: '2024-06-16T09:00:00', totalVolume: 500 },
      { id: 5, localDate: '2024-05-30', startedAt: '2024-05-30T09:00:00', totalVolume: 9000 },
    ]
    expect(weeklyVolume(workouts, new Map(), now)).toBe(3500)
  })

  it('incluye workouts sin localDate via startedAt', () => {
    const workouts = [
      { id: 1, localDate: undefined, startedAt: '2024-06-11T09:00:00', totalVolume: 500 },
    ]
    expect(weeklyVolume(workouts, new Map(), now)).toBe(500)
  })

  it('devuelve 0 sin workouts', () => {
    expect(weeklyVolume([], new Map(), now)).toBe(0)
  })
})
