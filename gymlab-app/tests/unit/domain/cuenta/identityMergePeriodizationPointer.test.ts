// Propósito: C8 — el puntero `periodization.activeUid` se fusiona por C7 (updatedAt más reciente) y el plan activo resultante se deriva del puntero fusionado, no de los flags `isActive`.
// Cubre: F150 U2 (S4, C8) · Ejecutar: npx vitest run tests/unit/domain/cuenta/identityMergePeriodizationPointer.test.ts
import { describe, expect, it } from 'vitest'
import { planIdentityMerge, type Row } from '@/domain/identityMerge'

const OLD = '2026-01-01T00:00:00.000Z'
const NEW = '2026-02-01T00:00:00.000Z'
const POINTER = 'periodization.activeUid'

const planRow = (uid: string, isActive: boolean, updatedAt: string): Row => ({
  id: 1,
  uid,
  name: uid,
  startDate: '2026-01-01',
  mesocycles: [],
  isActive,
  createdAt: OLD,
  updatedAt,
})
const pointerRow = (value: string, updatedAt: string): Row => ({
  key: POINTER,
  value,
  updatedAt,
})

const finalPlans = (target: Row[], writes: Row[]): Map<unknown, Row> =>
  new Map(
    [...target, ...writes].map((row) => [row.uid, row]),
  )

describe('identityMerge · puntero de periodización (C8)', () => {
  it('con punteros T viejo y S nuevo gana el puntero S y el plan S queda activo', () => {
    const targetPlans = [planRow('T', true, OLD)]
    const sourcePlans = [planRow('S', true, NEW)]
    const plan = planIdentityMerge(
      {
        periodizationPlans: sourcePlans,
        meta: [pointerRow('S', NEW)],
      },
      {
        periodizationPlans: targetPlans,
        meta: [pointerRow('T', OLD)],
      },
    )

    const metaWrites = (plan.writes.meta ?? []).filter((row) => row['key'] === POINTER)
    expect(metaWrites).toEqual([pointerRow('S', NEW)])
    expect(plan.counts.meta?.replaced).toBe(1)

    const merged = finalPlans(targetPlans, plan.writes.periodizationPlans ?? [])
    expect(merged.get('S')?.isActive).toBe(true)
    expect(merged.get('T')?.isActive).toBe(false)
    expect([...merged.values()].filter((row) => row.isActive === true)).toHaveLength(1)
  })

  it('si el puntero del destino es más reciente, manda el puntero aunque la fila fuente sea más nueva', () => {
    const targetPlans = [planRow('T', true, OLD)]
    const sourcePlans = [planRow('S', true, NEW)]
    const plan = planIdentityMerge(
      {
        periodizationPlans: sourcePlans,
        meta: [pointerRow('S', OLD)],
      },
      {
        periodizationPlans: targetPlans,
        meta: [pointerRow('T', NEW)],
      },
    )

    expect((plan.writes.meta ?? []).filter((row) => row['key'] === POINTER)).toEqual([])
    const merged = finalPlans(targetPlans, plan.writes.periodizationPlans ?? [])
    expect(merged.get('T')?.isActive).toBe(true)
    expect(merged.get('S')?.isActive).toBe(false)
    expect([...merged.values()].filter((row) => row.isActive === true)).toHaveLength(1)
  })

  it('puntero fuente colgante más nuevo que el destino no se escribe y gana el destino', () => {
    const targetPlans = [planRow('T', true, OLD)]
    const plan = planIdentityMerge(
      { meta: [pointerRow('GONE', NEW)] },
      { periodizationPlans: targetPlans, meta: [pointerRow('T', OLD)] },
    )

    expect(
      (plan.writes.meta ?? []).filter((row) => row['key'] === POINTER),
    ).toEqual([])
    const merged = finalPlans(targetPlans, plan.writes.periodizationPlans ?? [])
    expect(merged.get('T')?.isActive).toBe(true)
    expect([...merged.values()].filter((row) => row.isActive === true)).toHaveLength(1)
  })

  it('puntero destino colgante y fuente legacy activa: cae al plan legacy S', () => {
    const targetPlans = [planRow('T', false, OLD)]
    const sourcePlans = [planRow('S', true, NEW)]
    const plan = planIdentityMerge(
      { periodizationPlans: sourcePlans },
      {
        periodizationPlans: targetPlans,
        meta: [pointerRow('GONE', OLD)],
      },
    )

    const pointerWrites = (plan.writes.meta ?? []).filter((row) => row['key'] === POINTER)
    expect(pointerWrites).toHaveLength(1)
    expect(pointerWrites[0].value).toBe('S')
    const merged = finalPlans(targetPlans, plan.writes.periodizationPlans ?? [])
    expect(merged.get('S')?.isActive).toBe(true)
    expect(merged.get('T')?.isActive).toBe(false)
    expect([...merged.values()].filter((row) => row.isActive === true)).toHaveLength(1)
  })

  it('empate de timestamps conserva el puntero del destino', () => {
    const targetPlans = [planRow('T', true, OLD)]
    const sourcePlans = [planRow('S', true, NEW)]
    const plan = planIdentityMerge(
      { periodizationPlans: sourcePlans, meta: [pointerRow('S', OLD)] },
      { periodizationPlans: targetPlans, meta: [pointerRow('T', OLD)] },
    )

    expect((plan.writes.meta ?? []).filter((row) => row['key'] === POINTER)).toEqual([])
    const merged = finalPlans(targetPlans, plan.writes.periodizationPlans ?? [])
    expect(merged.get('T')?.isActive).toBe(true)
    expect(merged.get('S')?.isActive).toBe(false)
    expect([...merged.values()].filter((row) => row.isActive === true)).toHaveLength(1)
  })
})
