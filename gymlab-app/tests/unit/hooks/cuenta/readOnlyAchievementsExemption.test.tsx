// @vitest-environment jsdom
// Propósito: En solo lectura la evaluación de logros no escribe; se habilita solo para la evaluación que dispara el guardado del entreno empezado antes del solo lectura.
// Cubre: F148.7 S5 (L4) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/readOnlyAchievementsExemption.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { AchievementStats } from '@/domain/achievementProgress'
import type { AchievementsData } from '@/hooks/useAchievementsData'
import type { ExerciseCategory, MuscleGroup, Workout } from '@/domain/types'

const DEBOUNCE_MS = 600

const ctx = vi.hoisted(() => {
  const claimIfAbsent = vi.fn(async (_candidates: unknown[]) => ({
    inserted: [] as unknown[],
    existing: [] as unknown[],
  }))
  const getAll = vi.fn(async () => [] as unknown[])
  const setJson = vi.fn((_key: string, _value: unknown) => Promise.resolve())
  const getJson = vi.fn(() => Promise.resolve(null))
  const evaluateClaimCandidates = vi.fn(() => [
    {
      achievementId: 'inaugural',
      claimKey: 'inaugural:once',
      cycleKey: 'once',
      earnedLocalDate: '2027-04-10',
      criteriaVersion: '1',
    },
  ])
  const saveWorkoutSession = vi.fn(async () => ({ workoutId: 7 }))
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
  return { claimIfAbsent, getAll, setJson, getJson, evaluateClaimCandidates, saveWorkoutSession, data }
})

vi.mock('@/hooks/useAchievementsData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useAchievementsData')>()
  return { ...actual, useAchievementsData: () => ctx.data }
})
vi.mock('@/data/workoutSession', () => ({ saveWorkoutSession: ctx.saveWorkoutSession }))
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

import { LegacyWindowProvider } from '@/components/legacy/LegacyWindowProvider'
import { setUserDataReadOnly } from '@/data/readOnlyGuard'
import { addLocalDays } from '@/domain/dates'
import { legacyWindowState } from '@/domain/legacyWindow'
import { useAchievements } from '@/hooks/useAchievements'
import { useFinishWorkout } from '@/hooks/useFinishWorkout'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

const CUT = '2027-01-10'
const dayLocalDate = (day: number) => addLocalDays(CUT, day - 1)

const localNoonISO = (localDate: string): string => {
  const [year, month, day] = localDate.split('-').map(Number)
  return new Date(year!, month! - 1, day!, 12).toISOString()
}

// Estado de solo lectura (día 91) estable entre renders: el provider re-aplica
// el contexto en cada render sin cambiar de ventana.
const READ_ONLY_STATE = legacyWindowState({
  cohort: 'legacy',
  cutoverLocalDate: CUT,
  todayLocalDate: dayLocalDate(91),
})

const wrapper = ({ children }: { children: ReactNode }) => (
  <LegacyWindowProvider state={READ_ONLY_STATE}>{children}</LegacyWindowProvider>
)

const startWorkoutOnDay90 = () =>
  useActiveWorkoutStore.setState({
    startedAt: localNoonISO(dayLocalDate(90)),
    exercises: [
      {
        exerciseId: 1,
        exerciseName: 'Prensa',
        sets: [
          {
            id: 's1',
            exerciseId: 1,
            exerciseName: 'Prensa',
            setNumber: 1,
            weightKg: 80,
            reps: 10,
            completed: true,
          },
        ],
      },
    ],
  })

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  setUserDataReadOnly(false)
  useActiveWorkoutStore.getState().reset()
  ctx.data.workouts = []
  ctx.data.photoCount = 0
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  setUserDataReadOnly(false)
  useActiveWorkoutStore.getState().reset()
})

describe('evaluación de logros en solo lectura (S5)', () => {
  it('sin entreno heredado guardado la evaluación de logros no corre ni escribe', async () => {
    renderHook(() => useAchievements(), { wrapper })

    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })

    expect(ctx.evaluateClaimCandidates).not.toHaveBeenCalled()
    expect(ctx.claimIfAbsent).not.toHaveBeenCalled()
    expect(ctx.setJson).not.toHaveBeenCalled()
  })

  it('guardar el entreno empezado el día 90 habilita la evaluación de logros que dispara el guardado', async () => {
    startWorkoutOnDay90()
    const achievements = renderHook(() => useAchievements(), { wrapper })
    const finish = renderHook(() => useFinishWorkout([]), { wrapper })

    // Antes de guardar: en solo lectura la evaluación queda bloqueada.
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })
    expect(ctx.evaluateClaimCandidates).not.toHaveBeenCalled()

    // Termina el entreno heredado: se guarda y se limpia la sesión activa.
    await act(async () => {
      await finish.result.current()
    })
    expect(ctx.saveWorkoutSession).toHaveBeenCalledTimes(1)
    expect(useActiveWorkoutStore.getState().startedAt).toBeNull()

    // El entreno guardado cambia la firma de logros y dispara su evaluación.
    const saved: Workout = {
      id: 7,
      startedAt: localNoonISO(dayLocalDate(90)),
      finishedAt: localNoonISO(dayLocalDate(91)),
      routineId: null,
      routineDayId: null,
      localDate: dayLocalDate(91),
      notes: '',
    }
    ctx.data.workouts = [saved]
    achievements.rerender()
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })

    expect(ctx.evaluateClaimCandidates).toHaveBeenCalledTimes(1)
    expect(ctx.claimIfAbsent).toHaveBeenCalledTimes(1)

    // El permiso se consumió en ese pase: otra evaluación en solo lectura queda bloqueada.
    ctx.data.photoCount = 1
    achievements.rerender()
    await act(async () => {
      vi.advanceTimersByTime(DEBOUNCE_MS)
    })
    expect(ctx.evaluateClaimCandidates).toHaveBeenCalledTimes(1)
    expect(ctx.claimIfAbsent).toHaveBeenCalledTimes(1)
  })
})
