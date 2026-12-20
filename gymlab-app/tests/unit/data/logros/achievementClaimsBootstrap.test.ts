// Propósito: La adopción legacy de claims conserva conteos y claves once de forma idempotente.
// Cubre: bootstrap legacy achievement claims
import { describe, expect, it } from 'vitest'
import {
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_COUNTS_KEY,
  UNLOCKED_ACHIEVEMENTS_KEY,
} from '@/domain/achievementKeys'
import {
  evaluateClaimCandidates,
  type AchievementClaimCandidate,
  type ClaimEvaluationFacts,
} from '@/domain/achievementClaims'
import type { AchievementStats } from '@/domain/achievementProgress'
import type { AchievementClaimRepository, ClaimInsertResult } from '@/data/repositories/types'
import type { AchievementClaimRow } from '@/domain/types'
import type { MetaRepository } from '@/data/repositories/dexie/metaRepo'
import {
  ensureAchievementClaimsBootstrapped,
  legacyClaimsFromState,
  MAX_LEGACY_CLAIMS,
} from '@/data/achievementClaimsBootstrap'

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

const makeRepo = (initial: AchievementClaimCandidate[] = []) => {
  const stored = new Map(initial.map((claim) => [claim.claimKey, claim]))
  const repo = {
    claimIfAbsent: async (
      candidates: AchievementClaimCandidate[],
    ): Promise<ClaimInsertResult> => {
      const inserted: AchievementClaimRow[] = []
      const existing: AchievementClaimRow[] = []
      for (const candidate of candidates) {
        const row = {
          ...candidate,
          id: stored.size + 1,
          uid: `uid-${stored.size + 1}`,
          createdAt: '2026-12-06T10:00:00.000Z',
          updatedAt: '2026-12-06T10:00:00.000Z',
        }
        if (stored.has(candidate.claimKey)) {
          existing.push(row)
        } else {
          stored.set(candidate.claimKey, candidate)
          inserted.push(row)
        }
      }
      return { inserted, existing }
    },
  } as unknown as AchievementClaimRepository
  return { repo, stored }
}

const makeMeta = (initial: Record<string, unknown> = {}) => {
  const store = new Map<string, unknown>(Object.entries(initial))
  const meta = {
    getJson: async <T>(key: string, fallback: T): Promise<T> =>
      store.has(key) ? (store.get(key) as T) : fallback,
    setJson: async <T>(key: string, value: T): Promise<unknown> => {
      store.set(key, value)
      return undefined
    },
  } as unknown as Pick<MetaRepository, 'getJson' | 'setJson'>
  return { meta, store }
}

describe('legacyClaimsFromState', () => {
  it('preserves the count of a repeatable achievement with deterministic legacy keys', () => {
    const claims = legacyClaimsFromState({
      unlockedIds: ['diez-mil-dia'],
      counts: { 'diez-mil-dia': 3 },
      activationLocalDate: '2026-12-06',
    })

    expect(claims.map((claim) => claim.claimKey)).toEqual([
      'diez-mil-dia:legacy:1',
      'diez-mil-dia:legacy:2',
      'diez-mil-dia:legacy:3',
    ])
    expect(claims.every((claim) => claim.cycleKey.startsWith('legacy:'))).toBe(true)
    expect(claims.every((claim) => claim.criteriaVersion === 'legacy')).toBe(true)
    expect(claims.every((claim) => claim.earnedLocalDate === '2026-12-06')).toBe(true)
  })

  it('uses the once key for a one-time achievement so future evaluation is idempotent', () => {
    const claims = legacyClaimsFromState({
      unlockedIds: ['inaugural'],
      counts: { inaugural: 1 },
      activationLocalDate: '2026-12-06',
    })

    expect(claims).toHaveLength(1)
    expect(claims[0]?.claimKey).toBe('inaugural:once')
    expect(claims[0]?.cycleKey).toBe('once')
  })

  it('preserves extra counts of a one-time achievement without repeating the once key', () => {
    const claims = legacyClaimsFromState({
      unlockedIds: ['inaugural'],
      counts: { inaugural: 3 },
      activationLocalDate: '2026-12-06',
    })

    expect(claims.map((claim) => claim.claimKey)).toEqual([
      'inaugural:once',
      'inaugural:legacy:2',
      'inaugural:legacy:3',
    ])
  })

  it('falls back to one claim when the count is missing', () => {
    const claims = legacyClaimsFromState({
      unlockedIds: ['diez-mil-dia'],
      counts: {},
      activationLocalDate: '2026-12-06',
    })

    expect(claims.map((claim) => claim.claimKey)).toEqual(['diez-mil-dia:legacy:1'])
  })

  it.each([0, -3, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'falls back to one claim for an invalid count (%s)',
    (count) => {
      const claims = legacyClaimsFromState({
        unlockedIds: ['diez-mil-dia'],
        counts: { 'diez-mil-dia': count },
        activationLocalDate: '2026-12-06',
      })

      expect(claims.map((claim) => claim.claimKey)).toEqual(['diez-mil-dia:legacy:1'])
    },
  )

  it('clamps a huge finite count so a corrupt meta value cannot explode the claim set', () => {
    const claims = legacyClaimsFromState({
      unlockedIds: ['diez-mil-dia'],
      counts: { 'diez-mil-dia': 1_000_000 },
      activationLocalDate: '2026-12-06',
    })

    expect(claims).toHaveLength(MAX_LEGACY_CLAIMS)
    expect(claims[claims.length - 1]?.claimKey).toBe(
      `diez-mil-dia:legacy:${MAX_LEGACY_CLAIMS}`,
    )
  })

  it('uses the same once key as the evaluation pipeline', () => {
    const facts: ClaimEvaluationFacts = {
      workouts: [],
      completedSets: [],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 1 }),
      activationLocalDate: '2026-11-01',
      todayLocalDate: '2026-12-06',
    }
    const evaluated = evaluateClaimCandidates(facts).find(
      (candidate) => candidate.achievementId === 'inaugural',
    )
    const bootstrapped = legacyClaimsFromState({
      unlockedIds: ['inaugural'],
      counts: { inaugural: 1 },
      activationLocalDate: '2026-12-06',
    })

    expect(evaluated).toBeDefined()
    expect(bootstrapped[0]?.claimKey).toBe(evaluated?.claimKey)
  })

  it('returns no claims for an empty unlock list', () => {
    expect(
      legacyClaimsFromState({
        unlockedIds: [],
        counts: { inaugural: 5 },
        activationLocalDate: '2026-12-06',
      }),
    ).toEqual([])
  })
})

describe('ensureAchievementClaimsBootstrapped', () => {
  it('sets the activation date once and inserts the legacy claims', async () => {
    const { repo, stored } = makeRepo()
    const { meta, store } = makeMeta({
      [UNLOCKED_ACHIEVEMENTS_KEY]: ['diez-mil-dia'],
      [ACHIEVEMENT_COUNTS_KEY]: { 'diez-mil-dia': 2 },
    })

    const result = await ensureAchievementClaimsBootstrapped({
      claimRepo: repo,
      meta,
      todayLocalDate: '2026-12-06',
    })

    expect(result).toEqual({
      activationLocalDate: '2026-12-06',
      inserted: 2,
      reusedActivation: false,
    })
    expect(store.get(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY)).toBe('2026-12-06')
    expect(stored.size).toBe(2)
  })

  it('is idempotent: a second run inserts nothing and reuses the activation', async () => {
    const { repo, stored } = makeRepo()
    const { meta, store } = makeMeta({
      [UNLOCKED_ACHIEVEMENTS_KEY]: ['inaugural'],
      [ACHIEVEMENT_COUNTS_KEY]: { inaugural: 1 },
    })

    await ensureAchievementClaimsBootstrapped({ claimRepo: repo, meta, todayLocalDate: '2026-12-06' })
    const second = await ensureAchievementClaimsBootstrapped({
      claimRepo: repo,
      meta,
      todayLocalDate: '2026-12-07',
    })

    expect(second).toEqual({
      activationLocalDate: '2026-12-06',
      inserted: 0,
      reusedActivation: true,
    })
    expect(store.get(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY)).toBe('2026-12-06')
    expect(stored.size).toBe(1)
  })

  it('does not overwrite an existing activation date', async () => {
    const { repo } = makeRepo()
    const { meta, store } = makeMeta({
      [ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY]: '2026-01-01',
    })

    const result = await ensureAchievementClaimsBootstrapped({
      claimRepo: repo,
      meta,
      todayLocalDate: '2026-12-06',
    })

    expect(result).toEqual({
      activationLocalDate: '2026-01-01',
      inserted: 0,
      reusedActivation: true,
    })
    expect(store.get(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY)).toBe('2026-01-01')
  })

  it('sets activation on a fresh install with no legacy state', async () => {
    const { repo, stored } = makeRepo()
    const { meta } = makeMeta()

    const result = await ensureAchievementClaimsBootstrapped({
      claimRepo: repo,
      meta,
      todayLocalDate: '2026-12-06',
    })

    expect(result.inserted).toBe(0)
    expect(stored.size).toBe(0)
    expect(result.activationLocalDate).toBe('2026-12-06')
  })

  it('reuses the activation written before a failed claim insert', async () => {
    const { meta, store } = makeMeta({
      [UNLOCKED_ACHIEVEMENTS_KEY]: ['diez-mil-dia'],
      [ACHIEVEMENT_COUNTS_KEY]: { 'diez-mil-dia': 2 },
    })
    const failing = {
      claimIfAbsent: async () => {
        throw new Error('boom')
      },
    } as unknown as AchievementClaimRepository

    await expect(
      ensureAchievementClaimsBootstrapped({
        claimRepo: failing,
        meta,
        todayLocalDate: '2026-12-06',
      }),
    ).rejects.toThrow('boom')
    expect(store.get(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY)).toBe('2026-12-06')

    const { repo } = makeRepo()
    const retry = await ensureAchievementClaimsBootstrapped({
      claimRepo: repo,
      meta,
      todayLocalDate: '2026-12-07',
    })

    expect(retry).toEqual({
      activationLocalDate: '2026-12-06',
      inserted: 2,
      reusedActivation: true,
    })
  })

  it('does not duplicate a once claim that already exists', async () => {
    const existing = legacyClaimsFromState({
      unlockedIds: ['inaugural'],
      counts: { inaugural: 1 },
      activationLocalDate: '2026-12-06',
    })
    const { repo } = makeRepo(existing)
    const { meta } = makeMeta({
      [UNLOCKED_ACHIEVEMENTS_KEY]: ['inaugural'],
      [ACHIEVEMENT_COUNTS_KEY]: { inaugural: 1 },
      [ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY]: '2026-12-06',
    })

    const result = await ensureAchievementClaimsBootstrapped({
      claimRepo: repo,
      meta,
      todayLocalDate: '2026-12-07',
    })

    expect(result.inserted).toBe(0)
  })
})
