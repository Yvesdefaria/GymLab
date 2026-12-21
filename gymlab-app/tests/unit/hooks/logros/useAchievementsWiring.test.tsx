// @vitest-environment jsdom
// Propósito: Wiring de la evaluación de logros por claims (F158/T5): el host debouncea 600 ms, pide candidatos al dominio, inserta SOLO los faltantes y anuncia los claims insertados (incluidas repeticiones de un logro ya desbloqueado).
// Cubre: F158/T5
// Wiring de la evaluación de logros por claims (F158/T5): el host debouncea
// 600 ms, pide candidatos al dominio, inserta SOLO los faltantes y anuncia los
// claims insertados (incluidas repeticiones de un logro ya desbloqueado).
// Ya no escribe meta: contadores y chapas salen de los claims.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { AchievementStats } from '@/domain/achievementProgress'
import type { AchievementsData } from '@/hooks/useAchievementsData'
import type { AchievementClaimRow, ExerciseCategory, MuscleGroup } from '@/domain/types'

const DEBOUNCE_MS = 600

const ctx = vi.hoisted(() => {
  const claimIfAbsent = vi.fn(async (_candidates: unknown[]) => ({
    inserted: [] as unknown[],
    existing: [] as unknown[],
  }))
  // Tabla completa simulada: el delta de chapas se calcula con una lectura
  // fresca post-inserción (el `counts` del render puede estar viejo).
  const claimRows: unknown[] = []
  const getAll = vi.fn(async () => claimRows)
  const setJson = vi.fn((_key: string, _value: unknown) => Promise.resolve())
  const getJson = vi.fn(() => Promise.resolve(null))
  const evaluateClaimCandidates = vi.fn(() => [
    {
      achievementId: 'volumen-semanal',
      claimKey: 'volumen-semanal:week:2026-12-01',
      cycleKey: 'week:2026-12-01',
      earnedLocalDate: '2026-12-07',
      criteriaVersion: '1',
    },
  ])
  const data: AchievementsData = {
    ready: true,
    workouts: [],
    prs: [],
    bestPrs: [],
    completedSets: [],
    claims: [],
    savedIds: [],
    counts: {},
    collectibles: [],
    activationLocalDate: '2026-11-01',
    cycleProgress: {},
    stepDays: [],
    meals: [],
    bodyWeights: [],
    photoCount: 0,
    exerciseCategories: new Map<number, ExerciseCategory>(),
    exerciseMuscles: new Map<number, MuscleGroup>(),
    guideCount: 0,
    streak: { currentStreak: 0, longestStreak: 1, lastWorkoutDate: null },
    stats: {} as AchievementStats,
    progress: {},
  }
  return { claimIfAbsent, claimRows, getAll, getJson, setJson, evaluateClaimCandidates, data }
})

const insertedClaim = (
  achievementId: string,
  claimKey: string,
  id = 1,
): AchievementClaimRow => ({
  id,
  uid: `uid-${id}`,
  achievementId,
  claimKey,
  cycleKey: claimKey.split(':').slice(1).join(':'),
  earnedLocalDate: '2026-12-07',
  criteriaVersion: '1',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
})

vi.mock('@/hooks/useAchievementsData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useAchievementsData')>()
  return { ...actual, useAchievementsData: () => ctx.data }
})

vi.mock('@/data/repositories/facades/achievements', () => ({
  achievementClaimRepo: { claimIfAbsent: ctx.claimIfAbsent, getAll: ctx.getAll },
}))
vi.mock('@/data/repositories/facades/meta', () => ({
  metaRepo: { getJson: ctx.getJson, setJson: ctx.setJson },
}))

vi.mock('@/domain/achievementClaims', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/domain/achievementClaims')>()
  return { ...actual, evaluateClaimCandidates: ctx.evaluateClaimCandidates }
})

vi.mock('@/domain/achievements', () => ({
  getAchievement: (id: string) => ({
    id,
    titleKey: `logros.${id}`,
    descriptionKey: `logros.${id}.detalle`,
    icon: 'trophy',
  }),
}))

import { useAchievements } from '@/hooks/useAchievements'

describe('useAchievements — evaluación por claims (F158/T5)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    // Fixture estable: cada test parte del mismo estado base.
    ctx.data.ready = true
    ctx.data.activationLocalDate = '2026-11-01'
    ctx.data.workouts = []
    ctx.data.photoCount = 0
    ctx.data.savedIds = []
    ctx.data.counts = {}
    ctx.data.collectibles = []
    ctx.claimRows.length = 0
    ctx.claimIfAbsent.mockResolvedValue({ inserted: [], existing: [] })
    ctx.getAll.mockClear()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('debouncea 600 ms antes de evaluar candidatos', async () => {
    renderHook(() => useAchievements())

    expect(ctx.evaluateClaimCandidates).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS - 1))
    expect(ctx.evaluateClaimCandidates).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    expect(ctx.evaluateClaimCandidates).toHaveBeenCalledTimes(1)
  })

  it('inserta candidatos y anuncia solo los claims insertados', async () => {
    ctx.data.counts = { 'volumen-semanal': 1 }
    const inserted = insertedClaim('volumen-semanal', 'volumen-semanal:week:2026-12-01')
    ctx.claimRows.push(insertedClaim('volumen-semanal', 'volumen-semanal:legacy:1', 9), inserted)
    ctx.claimIfAbsent.mockResolvedValue({ inserted: [inserted], existing: [] })

    const { result } = renderHook(() => useAchievements())
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })

    expect(ctx.claimIfAbsent).toHaveBeenCalledTimes(1)
    expect(ctx.claimIfAbsent.mock.calls[0]![0]).toHaveLength(1)
    expect(result.current.achievements.map((a) => a.id)).toEqual(['volumen-semanal'])
    // count 1 → 2: la primera variante de chapa se anuncia.
    expect(result.current.newGranted).toEqual([
      { achievementId: 'volumen-semanal', variantId: 'polished' },
    ])
    // La verdad sale de claims: el camino viejo de meta no se escribe; sólo
    // se persisten la base acumulativa, la activación propia (T9a) y la base de pr-10kg (T10).
    expect(ctx.setJson).toHaveBeenCalledTimes(3)
    expect(ctx.setJson.mock.calls[0]![0]).toBe('achievementCumulativeBase')
    expect(ctx.setJson.mock.calls[1]![0]).toBe('achievementPolicyActivation')
    const activation = ctx.setJson.mock.calls[1]![1] as Record<string, string>
    expect(Object.keys(activation).sort()).toEqual(
      ['cincuenta-mil-semana', 'entreno-12-semanas', 'entreno-5-dias', 'entreno-90min', 'maraton', 'nutricion-proteina', 'racha-30-dias', 'racha-4', 'racha-7-dias'],
    )
    // El evaluador recibe la misma activación que se persistió.
    const evaluated = (ctx.evaluateClaimCandidates.mock.calls as unknown as [{ policyActivation?: unknown }][])[0]![0]
    expect(evaluated.policyActivation).toEqual(activation)
    // T10: la base de pr-10kg también se persiste y llega al evaluador.
    expect(ctx.setJson.mock.calls[2]![0]).toBe('achievementPrBase')
    expect((evaluated as { prBase?: unknown }).prBase).toEqual(ctx.setJson.mock.calls[2]![1])
  })

  it('un segundo pase sin claims nuevos no anuncia ni vuelve a insertar de más', async () => {
    ctx.claimIfAbsent.mockResolvedValue({
      inserted: [insertedClaim('volumen-semanal', 'volumen-semanal:week:2026-12-01')],
      existing: [],
    })

    const { result, rerender } = renderHook(() => useAchievements())
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })
    expect(result.current.achievements).toHaveLength(1)

    ctx.claimIfAbsent.mockResolvedValue({ inserted: [], existing: [] })
    // Cambia un dato de la firma (fotos) para forzar la 2ª evaluación.
    ctx.data.photoCount = 1
    rerender()
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })

    expect(ctx.evaluateClaimCandidates).toHaveBeenCalledTimes(2)
    expect(result.current.achievements.map((a) => a.id)).toEqual(['volumen-semanal'])
  })

  it('anuncia una repetición aunque el logro ya estuviera desbloqueado', async () => {
    ctx.data.savedIds = ['volumen-semanal']
    ctx.data.counts = { 'volumen-semanal': 1 }
    const repeat = insertedClaim('volumen-semanal', 'volumen-semanal:week:2026-12-08', 2)
    ctx.claimRows.push(insertedClaim('volumen-semanal', 'volumen-semanal:legacy:1', 9), repeat)
    ctx.claimIfAbsent.mockResolvedValue({ inserted: [repeat], existing: [] })

    const { result } = renderHook(() => useAchievements())
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })

    // El logro ya estaba en savedIds; el claim nuevo igual se celebra.
    expect(result.current.achievements.map((a) => a.id)).toEqual(['volumen-semanal'])
    expect(result.current.newGranted).toEqual([
      { achievementId: 'volumen-semanal', variantId: 'polished' },
    ])
  })

  it('no evalúa sin activación (bootstrap pendiente)', async () => {
    ctx.data.activationLocalDate = null

    renderHook(() => useAchievements())
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })

    expect(ctx.evaluateClaimCandidates).not.toHaveBeenCalled()
    expect(ctx.claimIfAbsent).not.toHaveBeenCalled()
  })
})
