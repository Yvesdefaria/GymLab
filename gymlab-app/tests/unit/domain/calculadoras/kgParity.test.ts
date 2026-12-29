// Propósito: Paridad byte a byte en kg del cálculo de discos y de los redondeos de carga/progresión (S1): una malla de entradas contra valores fijos generados del código anterior.
// Cubre: Fase 160 T5 (S1) · Ejecutar: npm test -- kgParity
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { platesForWeight, platesForWeightInUnits, STANDARD_PLATES } from '@/domain/calculators/plates'
import { recommendLoad } from '@/domain/loadRecommendation'
import {
  buildEscalada,
  decideStep,
  planDayProposal,
  type WorkingSetLike,
} from '@/domain/workingProgression'

interface PlateCase {
  target: number
  inventory: Record<string, number> | null
  result: {
    barKg: number
    perSide: number[]
    totalLoaded: number
    exact: boolean
    missing: { plate: number; pairs: number }[]
  }
}

interface Expected {
  plates: PlateCase[]
  steps: { input: { prWeightKg: number; plateKg: number; microStepPct: number }; result: unknown }[]
  escaladas: { input: [number, number, number, number]; result: number[] }[]
  plans: { result: unknown }[]
  loads: { input: Record<string, number | undefined>; result: unknown }[]
}

const expected = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'kgParity.expected.json'), 'utf8'),
) as Expected

const NOW = new Date('2026-10-16T12:00:00.000Z')
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString()
const session = (workoutId: number, weightKg: number, reps: number, days = 10): WorkingSetLike[] =>
  Array.from({ length: 3 }, () => ({
    workoutId,
    weightKg,
    reps,
    completed: true,
    createdAt: ago(days),
  }))

const base80 = [...session(1, 80, 8, 20), ...session(2, 80, 8, 10)]
const stepSets = [
  base80,
  base80,
  [...base80, ...session(3, 90, 8, 5)],
  base80,
  base80,
]

describe('kg parity contra valores fijos del código anterior', () => {
  it('la malla de discos en kg devuelve exactamente los mismos resultados', () => {
    for (const entry of expected.plates) {
      const inventory = entry.inventory as Record<string, number> | null
      const old = platesForWeight(entry.target ?? 0, 20, STANDARD_PLATES, inventory)
      expect(old, JSON.stringify(entry)).toEqual(entry.result)
      const next = platesForWeightInUnits(entry.target ?? 0, 'kg', inventory)
      expect(
        {
          barKg: next.barKg,
          perSide: next.perSide,
          totalLoaded: next.totalLoadedKg,
          exact: next.exact,
          missing: next.missing,
        },
        JSON.stringify(entry),
      ).toEqual(entry.result)
    }
  })

  it('decideStep en kg conserva exactamente los mismos objetivos', () => {
    expected.steps.forEach((entry, index) => {
      expect(decideStep({ ...entry.input, sets: stepSets[index]!, units: 'kg' })).toEqual(entry.result)
    })
  })

  it('buildEscalada en kg conserva exactamente las mismas series', () => {
    for (const entry of expected.escaladas) {
      const [base, target, count, plate] = entry.input
      expect(buildEscalada(base, target, count, plate, 'kg')).toEqual(entry.result)
      expect(buildEscalada(base, target, count, plate)).toEqual(entry.result)
    }
  })

  it('planDayProposal en kg conserva exactamente la misma propuesta', () => {
    const sets = [
      ...session(1, 80, 10, 21),
      ...session(2, 80, 13, 14),
      ...session(3, 80, 15, 10),
      ...session(4, 80, 15, 5),
    ]
    const inputs = [
      { sets, setCount: 4, prWeightKg: 0, plateKg: 2.5, microStepPct: 2.5 },
      { sets, setCount: 3, prWeightKg: 82, plateKg: 2.5, microStepPct: 2.5 },
      { sets, setCount: 4, prWeightKg: 100, plateKg: 5, microStepPct: 2.5 },
    ]
    inputs.forEach((input, index) => {
      expect(planDayProposal({ ...input, now: NOW, units: 'kg' })).toEqual(expected.plans[index]!.result)
      expect(planDayProposal({ ...input, now: NOW })).toEqual(expected.plans[index]!.result)
    })
  })

  it('recommendLoad en kg conserva exactamente el mismo redondeo y techo', () => {
    for (const entry of expected.loads) {
      const input = entry.input as unknown as Parameters<typeof recommendLoad>[0]
      expect(recommendLoad({ ...input, units: 'kg' })).toEqual(entry.result)
      expect(recommendLoad(input)).toEqual(entry.result)
    }
  })
})
