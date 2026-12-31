// Propósito: Al unir teléfono y cuenta, los cuatro contadores de logros siguen la regla S13 (base por max avance sobre el total unido, fechas más recientes, premios conservados) en el planificador de identidad.
// Cubre: F150 U7 T3a (S13) · Ejecutar: npx vitest run tests/unit/domain/cuenta/achievementCounterIdentityMerge.test.ts
import { describe, expect, it } from 'vitest'
import { planIdentityMerge, type Row, type TableRows } from '@/domain/identityMerge'

const OLD = '2026-01-01T00:00:00.000Z'
const NEW = '2026-06-01T00:00:00.000Z'

const workout = (id: number, uid: string, localDate: string, updatedAt = OLD): Row => ({
  id,
  uid,
  startedAt: `${localDate}T10:00:00.000Z`,
  finishedAt: null,
  routineId: null,
  routineDayId: null,
  localDate,
  notes: '',
  updatedAt,
})

const metaRow = (key: string, value: unknown, updatedAt = OLD): Row => ({
  key,
  value: JSON.stringify(value),
  updatedAt,
})

const metaWrites = (plan: ReturnType<typeof planIdentityMerge>, key: string): Row | undefined =>
  (plan.writes.meta ?? []).find((row) => row.key === key)

describe('S13 · vínculo con el motor de identidad', () => {
  it('cuenta vacía: los contadores del teléfono pasan tal cual, sin rescribir su valor ni su hora', () => {
    const phone: TableRows = {
      meta: [
        metaRow('achievementCumulativeBase', { 'sesiones-50': 40 }, OLD),
        metaRow('achievementPrBase', { '5': 80 }, OLD),
        metaRow('achievementPolicyActivation', { 'racha-7-dias': '2026-02-01' }, OLD),
        metaRow('achievementClaimsActivatedAt', '2026-01-10', OLD),
      ],
    }
    const plan = planIdentityMerge(phone, {})
    expect(metaWrites(plan, 'achievementCumulativeBase')).toEqual(
      metaRow('achievementCumulativeBase', { 'sesiones-50': 40 }, OLD),
    )
    expect(metaWrites(plan, 'achievementPrBase')).toEqual(metaRow('achievementPrBase', { '5': 80 }, OLD))
    expect(metaWrites(plan, 'achievementPolicyActivation')).toEqual(
      metaRow('achievementPolicyActivation', { 'racha-7-dias': '2026-02-01' }, OLD),
    )
    expect(metaWrites(plan, 'achievementClaimsActivatedAt')).toEqual(
      metaRow('achievementClaimsActivatedAt', '2026-01-10', OLD),
    )
  })

  it('une bases e historiales: base nueva = total unido − max avance, fechas más recientes y premios de ambos', () => {
    // Teléfono: 2 entrenos (a, b) base 0; cuenta: 2 entrenos (b, c) base 1.
    // Unión: 3 entrenos (a, b, c); avances 2 y 1 → base = 3 − 2 = 1.
    const phone: TableRows = {
      workouts: [
        workout(1, 'a', '2026-01-01'),
        workout(2, 'b', '2026-01-02'),
      ],
      workoutSets: [
        {
          id: 1,
          uid: 'p1',
          workoutId: 1,
          exerciseId: 5,
          setNumber: 1,
          weightKg: 110,
          reps: 5,
          completed: true,
          isWarmup: false,
          createdAt: OLD,
          updatedAt: OLD,
        },
      ],
      meta: [
        metaRow('achievementCumulativeBase', { 'sesiones-50': 0 }, NEW),
        metaRow('achievementPrBase', { '5': 100 }, NEW),
        metaRow('achievementPolicyActivation', { 'racha-7-dias': '2026-03-01' }, OLD),
        metaRow('achievementClaimsActivatedAt', '2026-10-01', OLD),
      ],
    }
    const account: TableRows = {
      workouts: [
        workout(1, 'b', '2026-01-02'),
        workout(2, 'c', '2026-01-03'),
      ],
      workoutSets: [
        {
          id: 1,
          uid: 's1',
          workoutId: 1,
          exerciseId: 5,
          setNumber: 1,
          weightKg: 120,
          reps: 5,
          completed: true,
          isWarmup: false,
          createdAt: OLD,
          updatedAt: OLD,
        },
      ],
      meta: [
        metaRow('achievementCumulativeBase', { 'sesiones-50': 0 }, OLD),
        metaRow('achievementPolicyActivation', { 'racha-7-dias': '2026-02-01', 'maraton': '2026-04-01' }, OLD),
        metaRow('achievementClaimsActivatedAt', '2026-09-01', OLD),
      ],
      achievementClaims: [
        { id: 1, uid: 'c1', claimKey: 'sesiones-50:total:1', achievementId: 'sesiones-50', cycleKey: 'total:1', earnedLocalDate: '2026-01-01', criteriaVersion: '1', updatedAt: OLD },
      ],
    }
    const plan = planIdentityMerge(phone, account)
    expect(plan.blockers).toEqual([])
    const cumulative = metaWrites(plan, 'achievementCumulativeBase')
    expect(JSON.parse(String(cumulative?.value))).toEqual({ 'sesiones-50': 1 })
    expect(String(cumulative?.updatedAt)).toBe(NEW)
    expect(JSON.parse(String(metaWrites(plan, 'achievementPolicyActivation')?.value))).toEqual({
      'racha-7-dias': '2026-03-01',
      'maraton': '2026-04-01',
    })
    expect(JSON.parse(String(metaWrites(plan, 'achievementClaimsActivatedAt')?.value))).toBe(
      '2026-10-01',
    )
    // PR: el teléfono avanza 10 (110−100) y la cuenta 0 sin base; pico unido 120 → base 110.
    const prBase = JSON.parse(String(metaWrites(plan, 'achievementPrBase')?.value)) as Record<string, number>
    expect(prBase).toEqual({ '5': 110 })
  })
})
