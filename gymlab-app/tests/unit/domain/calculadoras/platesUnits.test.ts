// Propósito: Discos en libras (S1): barra de 45 lb, discos 45/35/25/10/5/2.5, propuestas de carga montables con esos discos y redondeo por unidad.
// Cubre: Fase 160 T5 (S1) · Ejecutar: npm test -- platesUnits
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BAR_LB,
  platesForWeightInUnits,
  roundToLoadableWeight,
  STANDARD_PLATES_LB,
} from '@/domain/calculators/plates'
import { parseWeightToKg, applyUnits, toDisplayWeight } from '@/domain/settings'
import { buildWorkoutSets } from '@/domain/session'
import { planDayProposal, type WorkingSetLike } from '@/domain/workingProgression'
import { recommendLoad } from '@/domain/loadRecommendation'
import { generateSuggestions } from '@/domain/sessionSuggestions'

const lb = (value: number) => parseWeightToKg(value, 'lb')

describe('discos en libras', () => {
  it('declara el set estándar de gimnasio en libras', () => {
    expect(STANDARD_PLATES_LB).toEqual([45, 35, 25, 10, 5, 2.5])
    expect(DEFAULT_BAR_LB).toBe(45)
  })

  it('calcula con barra de 45 lb y discos de libras', () => {
    const result = platesForWeightInUnits(lb(135), 'lb')
    expect(result.barKg).toBeCloseTo(lb(45), 10)
    expect(result.perSide).toEqual([45])
    expect(result.totalLoadedKg).toBeCloseTo(lb(135), 10)
    expect(result.exact).toBe(true)
    expect(result.missing).toEqual([])

    const hundred = platesForWeightInUnits(lb(100), 'lb')
    expect(hundred.perSide).toEqual([25, 2.5])
    expect(hundred.totalLoadedKg).toBeCloseTo(lb(100), 10)
    expect(hundred.exact).toBe(true)
  })

  it('bajo la barra de 45 lb no carga discos', () => {
    const result = platesForWeightInUnits(lb(40), 'lb')
    expect(result.perSide).toEqual([])
    expect(result.totalLoadedKg).toBeCloseTo(lb(45), 10)
    expect(result.exact).toBe(false)
  })

  it('usa el inventario en libras y no el de kg', () => {
    const result = platesForWeightInUnits(lb(135), 'lb', { '45': 1 })
    expect(result.perSide).toEqual([45])
    expect(result.exact).toBe(true)

    const missing = platesForWeightInUnits(lb(225), 'lb', { '45': 1 })
    expect(missing.perSide).toEqual([45])
    expect(missing.totalLoadedKg).toBeCloseTo(lb(135), 10)
    expect(missing.missing).toEqual([{ plate: 45, pairs: 1 }])
  })
})

describe('redondeo de carga en libras', () => {
  it('redondea a pesos montables con discos de libras', () => {
    const rounded = roundToLoadableWeight(lb(137), 'lb')
    expect(rounded).toBe(lb(135))
    expect(applyUnits(rounded, 'lb')).toBeCloseTo(135, 10)
    expect(platesForWeightInUnits(rounded, 'lb').exact).toBe(true)

    const up = roundToLoadableWeight(lb(138), 'lb')
    expect(up).toBe(lb(140))
    expect(platesForWeightInUnits(up, 'lb').exact).toBe(true)

  })

  it('nunca sube un peso ligero hasta la barra: mancuernas, poleas y máquinas pesan menos', () => {
    expect(roundToLoadableWeight(lb(40), 'lb')).toBe(lb(40))
    expect(roundToLoadableWeight(lb(12), 'lb')).toBe(lb(10))
    // Por debajo del menor salto no se pierde el peso: se afina a media libra.
    expect(roundToLoadableWeight(lb(2), 'lb')).toBe(lb(2))
    expect(roundToLoadableWeight(0, 'lb')).toBe(0)
  })

  it('la precarga repite el último peso en libras, también con mancuernas ligeras', () => {
    const preload = (weight: number, warmupEnabled = false) =>
      buildWorkoutSets({
        targetSets: 1,
        targetReps: 10,
        last: { weightKg: lb(weight), reps: 10 },
        preloadEnabled: true,
        preloadSetCount: 1,
        preloadMode: 'exact',
        preloadValue: 0,
        warmupEnabled,
        warmupPercents: [50],
        units: 'lb',
      }).map((set) => toDisplayWeight(set.weightKg, 'lb'))
    for (const weight of [2, 12, 15, 17.5, 22.5, 135]) expect(preload(weight)).toEqual([weight])
    expect(preload(15, true)).toEqual([10, 15])
    expect(preload(135, true)).toEqual([70, 135])
  })

  it('bajar peso con esfuerzo alto baja de verdad en cargas ligeras', () => {
    const sets = [1, 2, 3].map((id) => ({
      id, workoutId: 1, exerciseId: 1, setNumber: id, weightKg: lb(20), reps: 8, rpe: 10,
      completed: true, isWarmup: false, createdAt: '2026-10-16T12:00:00.000Z',
    }))
    const found = generateSuggestions(sets as never, {
      units: 'lb',
      activeSets: [{ exerciseId: 1, completed: false, isWarmup: false, weightKg: lb(20) }],
    } as never).find((s) => s.type === 'decrease')
    expect(found?.action).toEqual({ kind: 'applyWeight', targetKg: lb(15) })
  })

  it('la progresión en lb propone pesos montables con discos de libras', () => {
    const now = new Date('2026-10-16T12:00:00.000Z')
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
    const session = (workoutId: number, weightKg: number, reps: number, days: number): WorkingSetLike[] =>
      Array.from({ length: 3 }, () => ({
        workoutId,
        weightKg,
        reps,
        completed: true,
        createdAt: ago(days),
      }))
    const sets = [
      ...session(1, lb(135), 10, 21),
      ...session(2, lb(135), 13, 14),
      ...session(3, lb(135), 15, 10),
      ...session(4, lb(135), 15, 5),
    ]
    const proposal = planDayProposal({ sets, setCount: 4, prWeightKg: 0, now, units: 'lb' })
    expect(proposal?.kind).toBe('escalada')
    if (proposal?.kind !== 'escalada') return
    expect(proposal.weightsKg).toEqual([lb(135), lb(135), lb(140), lb(140)])
    for (const weightKg of proposal.weightsKg) {
      expect(platesForWeightInUnits(weightKg, 'lb').exact).toBe(true)
    }
  })

  it('la recomendación de carga en lb redondea a discos de libras', () => {
    const result = recommendLoad({
      recentTopSetAvgKg: lb(135),
      lastSessionTopSetKg: 0,
      prWeightKg: 0,
      progressionPct: 2.5,
      units: 'lb',
    })
    expect(result.weightKg).toBe(lb(140))
    expect(result.baseKg).toBe(lb(135))
    expect(result.capped).toBe(false)
    expect(platesForWeightInUnits(result.weightKg, 'lb').exact).toBe(true)
  })

  it('las sugerencias en sesión en lb proponen bajar a un peso montable', () => {
    const suggestions = generateSuggestions(
      [{ exerciseId: 1, weightKg: lb(135), reps: 8, rpe: 10, setNumber: 1 }],
      {
        units: 'lb',
        activeSets: [
          { exerciseId: 1, weightKg: lb(140), completed: false, setNumber: 2 },
        ],
      },
    )
    const decrease = suggestions.find((s) => s.type === 'decrease')
    expect(decrease).toBeDefined()
    expect(decrease?.action).toEqual({ kind: 'applyWeight', targetKg: lb(130) })
    expect(decrease?.data?.amount).toBe(lb(5))
    if (decrease?.action?.kind === 'applyWeight') {
      expect(platesForWeightInUnits(decrease.action.targetKg, 'lb').exact).toBe(true)
    }
  })
})
