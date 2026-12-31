// Propósito: La unión de contadores de logros (S13) sigue la fórmula base = total unido − max avance, con deduplicación por uid, claves presentes en un solo lado, bases faltantes y valores inválidos saneados.
// Cubre: F150 U7 T3a (S13) · Ejecutar: npx vitest run tests/unit/domain/logros/achievementCounterMerge.test.ts
import { describe, expect, it } from 'vitest'
import {
  counterMeasuresFromHistory,
  mergeAchievementCounters,
  unionAchievementHistory,
} from '@/domain/achievementCounterMerge'
import type { AchievementStats } from '@/domain/achievementProgress'
import { emptyStats } from './statsFixture'

const measures = (
  stats: Partial<AchievementStats> = {},
  peaks: Record<string, number> = {},
) => ({
  stats: emptyStats(stats),
  peaks,
})

const workout = (uid: string, updatedAt: string) => ({
  id: 1,
  uid,
  startedAt: `${updatedAt.slice(0, 10)}T10:00:00.000Z`,
  finishedAt: null,
  routineId: null,
  routineDayId: null,
  localDate: updatedAt.slice(0, 10),
  notes: '',
  updatedAt,
})

const set = (uid: string, exerciseId: number, weightKg: number, updatedAt: string) => ({
  id: 1,
  uid,
  workoutId: 1,
  exerciseId,
  setNumber: 1,
  weightKg,
  reps: 5,
  completed: true,
  isWarmup: false,
  createdAt: updatedAt,
  updatedAt,
})

describe('S13 · fórmula de unión de contadores', () => {
  it('cuenta vacía: los contadores del teléfono pasan tal cual', () => {
    const phone = {
      claimsActivatedAt: '2026-01-10',
      cumulativeBase: { 'sesiones-50': 40 },
      policyActivation: { 'racha-7-dias': '2026-02-01' },
      prBase: { '5': 80 },
    }
    const merged = mergeAchievementCounters({
      phone,
      account: {},
      phoneMeasures: measures({ workoutCount: 100 }),
      accountMeasures: measures(),
      unionMeasures: measures({ workoutCount: 100 }),
    })
    expect(merged).toEqual({
      claimsActivatedAt: '2026-01-10',
      cumulativeBase: { 'sesiones-50': 40 },
      policyActivation: { 'racha-7-dias': '2026-02-01' },
      prBase: { '5': 80 },
    })
  })

  it('cuenta adelante: la base nueva conserva el mayor avance sin premiar de golpe', () => {
    // Teléfono: 10 entrenos desde base 0 (avance 10). Cuenta: 100 desde base 50 (avance 50).
    const merged = mergeAchievementCounters({
      phone: { cumulativeBase: { 'sesiones-50': 0 } },
      account: { cumulativeBase: { 'sesiones-50': 50 } },
      phoneMeasures: measures({ workoutCount: 10 }),
      accountMeasures: measures({ workoutCount: 100 }),
      unionMeasures: measures({ workoutCount: 110 }),
    })
    expect(merged.cumulativeBase?.['sesiones-50']).toBe(60)
  })

  it('teléfono adelante: manda su avance aunque la cuenta tenga más historial', () => {
    const merged = mergeAchievementCounters({
      phone: { cumulativeBase: { 'sesiones-50': 0 } },
      account: { cumulativeBase: { 'sesiones-50': 50 } },
      phoneMeasures: measures({ workoutCount: 100 }),
      accountMeasures: measures({ workoutCount: 110 }),
      unionMeasures: measures({ workoutCount: 110 }),
    })
    // avance teléfono 100, cuenta 60 → base = 110 − 100
    expect(merged.cumulativeBase?.['sesiones-50']).toBe(10)
  })

  it('historiales solapados con los mismos uids no suman dos veces el total unido', () => {
    const phoneHistory = {
      workouts: [workout('a', '2026-01-01T00:00:00.000Z'), workout('b', '2026-01-02T00:00:00.000Z')],
    }
    const accountHistory = {
      workouts: [workout('b', '2026-01-02T00:00:00.000Z'), workout('c', '2026-01-03T00:00:00.000Z')],
    }
    const union = unionAchievementHistory(phoneHistory, accountHistory)
    expect(union.workouts.map((row) => row.uid).sort()).toEqual(['a', 'b', 'c'])
    const unionMeasures = counterMeasuresFromHistory(union)
    const merged = mergeAchievementCounters({
      phone: { cumulativeBase: { 'sesiones-50': 0 } },
      account: { cumulativeBase: { 'sesiones-50': 1 } },
      phoneMeasures: counterMeasuresFromHistory(phoneHistory),
      accountMeasures: counterMeasuresFromHistory(accountHistory),
      unionMeasures,
    })
    // avances: teléfono 2, cuenta 2−1=1 → base = 3 − 2 = 1
    expect(merged.cumulativeBase?.['sesiones-50']).toBe(1)
  })

  it('logro o ejercicio presente solo en un lado conserva su avance', () => {
    const merged = mergeAchievementCounters({
      phone: {
        cumulativeBase: { 'millon-total': 500_000 },
        prBase: { '5': 100 },
      },
      account: {
        cumulativeBase: { 'cuerpo-30-pesos': 0 },
        prBase: { '6': 150 },
      },
      phoneMeasures: measures({ stepsTotal: 600_000 }, { '5': 110 }),
      accountMeasures: measures({ bodyWeightCount: 5 }, { '6': 200 }),
      unionMeasures: measures({ stepsTotal: 600_000, bodyWeightCount: 5 }, { '5': 110, '6': 200 }),
    })
    expect(merged.cumulativeBase).toEqual({
      'millon-total': 500_000,
      'cuerpo-30-pesos': 0,
    })
    expect(merged.prBase).toEqual({ '5': 100, '6': 150 })
  })

  it('bases faltantes: el lado sin base aporta avance 0 y no se inventan claves ausentes', () => {
    const merged = mergeAchievementCounters({
      phone: { cumulativeBase: { 'sesiones-50': 0 } },
      account: { cumulativeBase: { 'sesiones-500': 10 } },
      phoneMeasures: measures({ workoutCount: 20 }),
      accountMeasures: measures({ workoutCount: 30 }),
      unionMeasures: measures({ workoutCount: 50 }),
    })
    expect(merged.cumulativeBase?.['sesiones-50']).toBe(30)
    // sesiones-500: la cuenta tiene avance 20 y el teléfono sin base aporta 0 → base = 50 − 20.
    expect(merged.cumulativeBase?.['sesiones-500']).toBe(30)
    expect(merged.cumulativeBase?.['sesiones-500']).toBeLessThanOrEqual(50)
  })

  it('bases faltantes en un ejercicio: el otro lado conserva su avance', () => {
    const merged = mergeAchievementCounters({
      phone: { prBase: {} },
      account: { prBase: { '5': 80 } },
      phoneMeasures: measures({}, { '5': 100 }),
      accountMeasures: measures({}, { '5': 90 }),
      unionMeasures: measures({}, { '5': 100 }),
    })
    expect(merged.prBase).toEqual({ '5': 90 })
  })

  it('valores negativos, no finitos o absurdos se sanean y nunca producen bases inválidas', () => {
    const merged = mergeAchievementCounters({
      phone: {
        cumulativeBase: { 'sesiones-50': -50, 'millon-total': Number.NaN, 'primer-ano': 9999 },
        prBase: { '5': -5, '6': Number.POSITIVE_INFINITY },
      },
      account: {
        cumulativeBase: { 'sesiones-50': 40, 'cuerpo-30-pesos': -1 },
        prBase: { '5': 900, '6': 10 },
      },
      phoneMeasures: measures({ workoutCount: 100, daysSinceFirstWorkoutTotal: 10 }, { '5': 100, '6': 50 }),
      accountMeasures: measures({ workoutCount: 100, bodyWeightCount: 0 }, { '5': 100, '6': 50 }),
      unionMeasures: measures(
        { workoutCount: 100, daysSinceFirstWorkoutTotal: 10, bodyWeightCount: 0 },
        { '5': 100, '6': 50 },
      ),
    })
    expect(merged.cumulativeBase?.['sesiones-50']).toBe(40)
    expect(merged.cumulativeBase?.['millon-total']).toBeUndefined()
    expect(merged.cumulativeBase?.['primer-ano']).toBe(10)
    expect(merged.cumulativeBase?.['cuerpo-30-pesos']).toBeUndefined()
    expect(merged.prBase).toEqual({ '5': 100, '6': 10 })
    for (const value of Object.values(merged.cumulativeBase ?? {})) {
      expect(Number.isFinite(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
    }
    for (const value of Object.values(merged.prBase ?? {})) {
      expect(Number.isFinite(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
    }
  })

  it('fechas de activación: la más reciente válida, unión por logro y fechas absurdas ignoradas', () => {
    const merged = mergeAchievementCounters({
      phone: {
        claimsActivatedAt: '2026-10-01',
        policyActivation: { 'racha-7-dias': '2026-03-01', 'maraton': 'no-es-fecha' },
      },
      account: {
        claimsActivatedAt: '2026-09-01',
        policyActivation: { 'racha-7-dias': '2026-02-01', 'entreno-5-dias': '2026-04-01' },
      },
      phoneMeasures: measures(),
      accountMeasures: measures(),
      unionMeasures: measures(),
    })
    expect(merged.claimsActivatedAt).toBe('2026-10-01')
    expect(merged.policyActivation).toEqual({
      'racha-7-dias': '2026-03-01',
      'entreno-5-dias': '2026-04-01',
    })
  })

  it('une series por uid para los picos por ejercicio sin duplicar las compartidas', () => {
    const phoneHistory = {
      workouts: [workout('a', '2026-01-01T00:00:00.000Z')],
      workoutSets: [set('s1', 5, 100, '2026-01-01T00:00:00.000Z')],
    }
    const accountHistory = {
      workouts: [workout('a', '2026-01-01T00:00:00.000Z')],
      workoutSets: [set('s1', 5, 100, '2026-01-01T00:00:00.000Z'), set('s2', 5, 110, '2026-01-02T00:00:00.000Z')],
    }
    const union = unionAchievementHistory(phoneHistory, accountHistory)
    expect(union.workouts).toHaveLength(1)
    expect(union.workoutSets).toHaveLength(2)
    const unionMeasures = counterMeasuresFromHistory(union)
    expect(unionMeasures.peaks['5']).toBe(110)
    const merged = mergeAchievementCounters({
      phone: { prBase: { '5': 100 } },
      account: { prBase: { '5': 100 } },
      phoneMeasures: counterMeasuresFromHistory(phoneHistory),
      accountMeasures: counterMeasuresFromHistory(accountHistory),
      unionMeasures,
    })
    expect(merged.prBase?.['5']).toBe(100)
  })
})
