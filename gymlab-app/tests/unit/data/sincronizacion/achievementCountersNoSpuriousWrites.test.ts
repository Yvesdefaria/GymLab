// Propósito: Abrir o reiniciar la app con una cuenta no encola cambios por sí solo: escribir el mismo valor en meta no re-estampa ni captura, y reevaluar logros con las cuatro claves de contadores ya guardadas no crea filas en la outbox.
// Cubre: F150 T4i (S13, S11) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/achievementCountersNoSpuriousWrites.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/data/repositories/dexie/db', async () => {
  const { activeDeviceDb } = await import('../../../helpers/sincronizacion/activeDeviceDb')
  const proxy = new Proxy({} as Record<PropertyKey, unknown>, {
    get(_target, prop) {
      const db = activeDeviceDb() as unknown as Record<PropertyKey, unknown>
      const value = Reflect.get(db, prop, db)
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(db) : value
    },
  })
  return { db: proxy }
})

import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { openAccount, closeAccountDbs, outboxRows, rowsOf } from '../../../helpers/sincronizacion/pullFixtures'
import { setActiveDeviceDb } from '../../../helpers/sincronizacion/activeDeviceDb'
import { metaRepo } from '@/data/repositories/facades/meta'
import {
  bootstrapAchievementClaims,
  evaluateAchievementClaims,
} from '@/data/achievements/claimsWriter'
import {
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_CUMULATIVE_BASE_KEY,
  ACHIEVEMENT_POLICY_ACTIVATION_KEY,
  ACHIEVEMENT_PR_BASE_KEY,
} from '@/domain/achievementKeys'
import type { AchievementStats } from '@/domain/achievementProgress'
import type { Workout, WorkoutSet } from '@/domain/types'

const emptyStats = (overrides: Partial<AchievementStats> = {}): AchievementStats => ({
  workoutCount: 0,
  completedSetCount: 0,
  prCount: 0,
  longestStreak: 0,
  maxWeeklyVolume: 0,
  longestConsistentWeekRun: 0,
  cardioSetCount: 0,
  uniqueExerciseCount: 0,
  maxPrDeltaKg: 0,
  daysSinceFirstWorkout: 0,
  daysSinceFirstWorkoutTotal: 0,
  guideCount: 0,
  completedGuidesCount: 0,
  completedChallengeCount: 0,
  stepsTotal: 0,
  stepsMaxDay: 0,
  steps10kRun: 0,
  steps7dWindow: 0,
  stepsMonth: 0,
  mealsRegisteredCount: 0,
  consecutiveMealDays: 0,
  maxDailyProteinG: 0,
  mealDaysDistinct: 0,
  bodyWeightCount: 0,
  progressPhotoCount: 0,
  longestDailyWorkoutRun: 0,
  longestSessionMin: 0,
  cardioTotalSeconds: 0,
  stepsDistanceKm: 0,
  ...overrides,
})

const COUNTER_KEYS = [
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_CUMULATIVE_BASE_KEY,
  ACHIEVEMENT_POLICY_ACTIVATION_KEY,
  ACHIEVEMENT_PR_BASE_KEY,
] as const

let db: Awaited<ReturnType<typeof openAccount>>

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-30T12:00:00.000Z'))
  setAccountsUiEnabledForTests(true)
  db = await openAccount()
  setActiveDeviceDb(db)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  vi.useRealTimers()
  await closeAccountDbs()
})

describe('S13 · abrir o reiniciar la app no crea cambios por sí solo', () => {
  it('metaRepo.setJson con el mismo valor (aunque cambie el orden de claves) no escribe ni encola', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, { a: 1, b: 2 })
    await db.table('syncOutbox').clear()
    const before = (await rowsOf(db, 'meta')).find((row) => row.key === ACHIEVEMENT_CUMULATIVE_BASE_KEY)
      ?.updatedAt

    vi.setSystemTime(new Date('2026-12-30T13:00:00.000Z'))
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, { b: 2, a: 1 })

    const after = (await rowsOf(db, 'meta')).find((row) => row.key === ACHIEVEMENT_CUMULATIVE_BASE_KEY)
      ?.updatedAt
    expect(after).toBe(before)
    expect(await outboxRows(db)).toEqual([])
  })

  it('reiniciar con la cuenta y las cuatro claves ya guardadas no encola nada (historial vacío)', async () => {
    const snapshot = {
      activationLocalDate: '2026-12-30',
      workouts: [] as Workout[],
      completedSets: [] as WorkoutSet[],
      stepDays: [],
      meals: [],
      stats: emptyStats(),
      collectibles: [],
    }
    await bootstrapAchievementClaims('2026-12-30')
    await evaluateAchievementClaims(snapshot)
    const seeded = await rowsOf(db, 'meta')
    for (const key of COUNTER_KEYS) {
      expect(seeded.some((row) => row.key === key), key).toBe(true)
    }
    const stamps = Object.fromEntries(seeded.map((row) => [row.key, row.updatedAt]))
    await db.table('syncOutbox').clear()

    // "Reinicio": la app vuelve a arrancar con los mismos datos y evalúa otra vez.
    vi.setSystemTime(new Date('2026-12-30T13:00:00.000Z'))
    await bootstrapAchievementClaims('2026-12-30')
    await evaluateAchievementClaims(snapshot)

    expect(await outboxRows(db)).toEqual([])
    const after = await rowsOf(db, 'meta')
    for (const key of COUNTER_KEYS) {
      expect(after.find((row) => row.key === key)?.updatedAt, key).toBe(stamps[key])
    }
  })

  it('reiniciar con entrenos y series ya evaluadas tampoco encola nada', async () => {
    const workout: Workout = {
      id: 1,
      uid: '0193b0c4-7a11-7c3e-9a10-0000000000a1',
      startedAt: '2026-12-29T10:00:00.000Z',
      finishedAt: '2026-12-29T11:00:00.000Z',
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-29',
      notes: '',
      updatedAt: '2026-12-29T11:00:00.000Z',
    } as Workout
    const set: WorkoutSet = {
      id: 1,
      uid: '0193b0c4-7a11-7c3e-9a10-0000000000a2',
      workoutId: 1,
      exerciseId: 42,
      setNumber: 1,
      weightKg: 100,
      reps: 5,
      completed: true,
      isWarmup: false,
      createdAt: '2026-12-29T10:05:00.000Z',
      updatedAt: '2026-12-29T10:05:00.000Z',
    } as WorkoutSet
    const snapshot = {
      activationLocalDate: '2026-12-29',
      workouts: [workout],
      completedSets: [set],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 1, completedSetCount: 1 }),
      collectibles: [],
    }
    await bootstrapAchievementClaims('2026-12-29')
    await evaluateAchievementClaims(snapshot)
    await db.table('syncOutbox').clear()
    const stamps = Object.fromEntries((await rowsOf(db, 'meta')).map((row) => [row.key, row.updatedAt]))

    vi.setSystemTime(new Date('2026-12-30T13:00:00.000Z'))
    await bootstrapAchievementClaims('2026-12-29')
    await evaluateAchievementClaims(snapshot)

    expect(await outboxRows(db)).toEqual([])
    for (const key of COUNTER_KEYS) {
      const row = (await rowsOf(db, 'meta')).find((candidate) => candidate.key === key)
      expect(row?.updatedAt, key).toBe(stamps[key])
    }
  })
})
