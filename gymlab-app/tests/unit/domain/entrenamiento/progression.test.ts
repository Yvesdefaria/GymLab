// Propósito: Reglas del veredicto de progresión (F155.3): una sola fuente de verdad para subir, mantener, bajar y deload.
// Cubre: F155.3
// Reglas del veredicto de progresión (F155.3): una sola fuente de verdad para subir,
// mantener, bajar y deload. Puro: el dominio no sabe de React, Dexie ni i18n.
import { describe, expect, it } from 'vitest'
import {
  BACK_OFF_FACTOR,
  DELOAD_AFTER,
  DELOAD_FACTOR,
  VERDICT_RANGE_SPAN,
  judgeProgression,
  type ProgressionAttempt,
} from '@/domain/progression'

const set = (reps: number, weightKg = 60, completed = true, isWarmup = false) => ({
  reps,
  weightKg,
  completed,
  isWarmup,
})

const plan = (sets = 3, reps = 8) => ({ sets, reps })

const attempt = (reps: number[], weightKg = 60, p = plan()): ProgressionAttempt => ({
  plan: p,
  sets: reps.map((r) => set(r, weightKg)),
})

describe('judgeProgression', () => {
  it('sin plan no inventa veredicto', () => {
    const result = judgeProgression({ plan: null, sets: [set(8)], increment: 2.5 })
    expect(result.verdict).toBe('no-plan')
    expect(result.weightKg).toBeNull()
  })

  it('sube solo cuando todas las series del plan llegan al tope', () => {
    const result = judgeProgression({
      plan: plan(3, 8),
      sets: [set(8), set(8), set(8)],
      increment: 2.5,
    })
    expect(result.verdict).toBe('up')
    expect(result.weightKg).toBe(62.5)
    expect(result.reps).toBe('5-8')
    expect(result.reason).toBe('allTop')
  })

  it('mantiene con 12/9/8/6 (ninguna llega al tope, ninguna cae 2 bajo la base)', () => {
    const result = judgeProgression({
      plan: plan(4, 8),
      sets: [set(12), set(9), set(8), set(6)],
      increment: 2.5,
    })
    expect(result.verdict).toBe('hold')
    expect(result.weightKg).toBe(60)
    expect(result.reps).toBe('7')
  })

  it('baja con una serie 2 reps por debajo de la base', () => {
    const result = judgeProgression({
      plan: plan(3, 8),
      sets: [set(8), set(8), set(3)],
      increment: 2.5,
    })
    expect(result.verdict).toBe('down')
    expect(result.weightKg).toBe(Number((60 * BACK_OFF_FACTOR).toFixed(1)))
  })

  it('deload a las 3 sesiones seguidas sin cumplir', () => {
    const result = judgeProgression({
      plan: plan(4, 8),
      sets: [set(8), set(8), set(6), set(6)],
      increment: 2.5,
      history: [attempt([8, 8, 6, 6], 60, plan(4, 8)), attempt([8, 7, 6, 6], 60, plan(4, 8))],
    })
    expect(result.verdict).toBe('deload')
    expect(result.weightKg).toBe(Number((60 * DELOAD_FACTOR).toFixed(1)))
    expect(result.reason).toBe('stalled')
  })

  it('un cambio de peso corta la racha de fallos', () => {
    const result = judgeProgression({
      plan: plan(4, 8),
      sets: [set(8), set(8), set(6), set(6)],
      increment: 2.5,
      history: [attempt([8, 8, 6, 6], 55, plan(4, 8)), attempt([8, 7, 6, 6], 55, plan(4, 8))],
    })
    expect(result.verdict).toBe('hold')
  })

  it('un cambio de plan corta la racha', () => {
    const result = judgeProgression({
      plan: plan(4, 8),
      sets: [set(8), set(8), set(6), set(6)],
      increment: 2.5,
      history: [attempt([10, 9, 8, 8], 60, plan(4, 10)), attempt([10, 9, 8, 8], 60, plan(4, 10))],
    })
    expect(result.verdict).toBe('hold')
  })

  it('mejorar la serie baja al mismo peso corta la racha', () => {
    const result = judgeProgression({
      plan: plan(4, 8),
      sets: [set(9), set(8), set(8), set(7)],
      increment: 2.5,
      history: [attempt([8, 8, 6, 5], 60, plan(4, 8)), attempt([8, 7, 6, 5], 60, plan(4, 8))],
    })
    expect(result.verdict).toBe('hold')
  })

  it('las series extra y los warmups no mueven el plan', () => {
    const result = judgeProgression({
      plan: plan(3, 8),
      sets: [set(20, 60, true, true), set(8), set(8), set(8), set(2)],
      increment: 2.5,
    })
    expect(result.verdict).toBe('up')
  })

  it('una serie planificada sin completar es fallo, no un «bajar»', () => {
    const result = judgeProgression({
      plan: plan(3, 8),
      sets: [set(8), set(8)],
      increment: 2.5,
    })
    expect(result.verdict).toBe('hold')
    expect(result.reps).toBe('5')
  })

  it('cuerpo a cuerpo progresa reps y nunca inventa kg', () => {
    const up = judgeProgression({
      plan: plan(3, 10),
      sets: [set(10, 0), set(10, 0), set(10, 0)],
      increment: 2.5,
    })
    expect(up.verdict).toBe('up')
    expect(up.weightKg).toBeNull()
    expect(up.reps).toBe('11')

    const hold = judgeProgression({
      plan: plan(3, 10),
      sets: [set(9, 0), set(8, 0), set(8, 0)],
      increment: 2.5,
    })
    expect(hold.verdict).toBe('hold')
    expect(hold.weightKg).toBeNull()
  })

  it('expone los umbrales en un solo lugar', () => {
    expect(DELOAD_AFTER).toBe(3)
    expect(DELOAD_FACTOR).toBe(0.9)
    expect(BACK_OFF_FACTOR).toBe(0.95)
    expect(VERDICT_RANGE_SPAN).toBe(3)
  })
})
