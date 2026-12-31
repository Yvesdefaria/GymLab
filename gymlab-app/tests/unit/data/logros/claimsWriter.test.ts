// Propósito: El servicio data/achievements/claimsWriter persiste un claim (y el bootstrap legacy) sin montar AchievementsHost ni React.
// Cubre: Fase 160 · T1 (S2-S3, 07c H1) · Ejecutar: npm test
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { achievementClaimRepo } from '@/data/repositories/facades/achievements'
import { metaRepo } from '@/data/repositories/facades/meta'
import {
  bootstrapAchievementClaims,
  evaluateAchievementClaims,
} from '@/data/achievements/claimsWriter'
import type { AchievementStats } from '@/domain/achievementProgress'
import {
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_COUNTS_KEY,
  ACHIEVEMENT_CUMULATIVE_BASE_KEY,
  UNLOCKED_ACHIEVEMENTS_KEY,
} from '@/domain/achievementKeys'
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

const workout = (id: number, localDate: string): Workout => ({
  id,
  startedAt: `${localDate}T10:00:00.000Z`,
  finishedAt: `${localDate}T11:00:00.000Z`,
  routineId: null,
  routineDayId: null,
  localDate,
  notes: '',
})

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
})

afterEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
})

describe('claimsWriter (servicio sin UI)', () => {
  it('persiste un claim evaluado sin montar AchievementsHost', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, '2026-11-01')

    const outcome = await evaluateAchievementClaims({
      activationLocalDate: '2026-11-01',
      workouts: [workout(1, '2026-12-01')],
      completedSets: [],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 1 }),
      collectibles: [],
    })

    expect(outcome.achievements.map((achievement) => achievement.id)).toContain('inaugural')
    const claims = await achievementClaimRepo.getAll()
    expect(
      claims.some(
        (claim) => claim.achievementId === 'inaugural' && claim.claimKey === 'inaugural:once',
      ),
    ).toBe(true)
  })

  it('un cambio aplicado desde remoto no evalúa ni celebra (por origen); el siguiente cambio local sí', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, '2026-11-01')
    const remoteUid = '0193b0c4-7a11-7c3e-9a10-0000000000aa'
    const remote = { ...workout(1, '2026-12-01'), uid: remoteUid, updatedAt: '2026-12-01T10:00:00.000Z' }
    await db.table('syncState').put({
      key: `origin:workouts:${encodeURIComponent(remoteUid)}`,
      remoteUpdatedAt: '2026-12-01T10:00:00.000Z',
    } as never)
    const skipped = await evaluateAchievementClaims({
      activationLocalDate: '2026-11-01',
      workouts: [remote],
      completedSets: [],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 1 }),
      collectibles: [],
    })
    expect(skipped.inserted).toEqual([])
    expect(await achievementClaimRepo.getAll()).toEqual([])

    const local = await evaluateAchievementClaims({
      activationLocalDate: '2026-11-01',
      workouts: [workout(2, '2026-12-02')],
      completedSets: [],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 1 }),
      collectibles: [],
    })
    expect(local.inserted.length).toBeGreaterThan(0)
  })

  it('S13: tras vincular o primera descarga, lo del pasado se guarda sin celebrar y lo nuevo celebra una vez', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, '2026-11-01')
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, {
      'sesiones-50': 0,
      'sesiones-500': 0,
      'primer-ano': 0,
      'millon-total': 0,
      'pasos-50km': 0,
      'cardio-60min': 0,
      'cuerpo-30-pesos': 0,
      'cuerpo-10-fotos': 0,
      'nutricion-30-dias': 0,
    })
    const marker = '2026-12-10T00:00:00.000Z'
    await db.table('syncState').put({ key: 'achievementSilence', achievementSilentBefore: marker } as never)
    const oldWorkout = workout(1, '2026-12-01')
    const silent = await evaluateAchievementClaims({
      activationLocalDate: '2026-11-01',
      workouts: [oldWorkout],
      completedSets: [],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 1 }),
      collectibles: [],
    })
    expect(silent.inserted.map((claim) => claim.claimKey)).toContain('inaugural:once')
    expect(silent.achievements).toEqual([])
    expect(silent.newGranted).toEqual([])

    const newWorkout = { ...workout(2, '2026-12-11'), startedAt: '2026-12-11T10:00:00.000Z' }
    const newSet = {
      id: 1,
      uid: '0193b0c4-7a11-7c3e-9a10-0000000000bb',
      workoutId: 2,
      exerciseId: 5,
      setNumber: 1,
      weightKg: 50,
      reps: 5,
      completed: true,
      createdAt: '2026-12-11T10:05:00.000Z',
      updatedAt: '2026-12-11T10:05:00.000Z',
    } as WorkoutSet
    const celebrated = await evaluateAchievementClaims({
      activationLocalDate: '2026-11-01',
      workouts: [oldWorkout, newWorkout],
      completedSets: [newSet],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 2, completedSetCount: 1 }),
      collectibles: [],
    })
    expect(celebrated.inserted.map((claim) => claim.claimKey)).toContain('primer-paso:once')
    expect(celebrated.achievements.map((achievement) => achievement.id)).toContain('primer-paso')

    const again = await evaluateAchievementClaims({
      activationLocalDate: '2026-11-01',
      workouts: [oldWorkout, newWorkout],
      completedSets: [newSet],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 2, completedSetCount: 1 }),
      collectibles: [],
    })
    expect(again.inserted).toEqual([])
    expect(again.achievements).toEqual([])
  })

  it('S13: total:N no se repite ni se salta al cambiar de teléfono: el entreno 150 entrega y celebra una vez el tercero', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, '2026-11-01')
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, {
      'sesiones-50': 0,
      'sesiones-500': 0,
      'primer-ano': 0,
      'millon-total': 0,
      'pasos-50km': 0,
      'cardio-60min': 0,
      'cuerpo-30-pesos': 0,
      'cuerpo-10-fotos': 0,
      'nutricion-30-dias': 0,
    })
    await achievementClaimRepo.claimIfAbsent([
      { achievementId: 'inaugural', claimKey: 'inaugural:once', cycleKey: 'once', earnedLocalDate: '2026-11-01', criteriaVersion: '1' },
      { achievementId: 'sesiones-50', claimKey: 'sesiones-50:total:1', cycleKey: 'total:1', earnedLocalDate: '2026-11-01', criteriaVersion: '1' },
      { achievementId: 'sesiones-50', claimKey: 'sesiones-50:total:2', cycleKey: 'total:2', earnedLocalDate: '2026-11-01', criteriaVersion: '1' },
    ])
    const workouts = Array.from({ length: 150 }, (_, index) => workout(index + 1, '2026-12-30'))
    const outcome = await evaluateAchievementClaims({
      activationLocalDate: '2026-11-01',
      workouts,
      completedSets: [],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 150 }),
      collectibles: [],
    })
    const totalClaims = (await achievementClaimRepo.getAll()).filter(
      (claim) => claim.achievementId === 'sesiones-50' && claim.claimKey.startsWith('sesiones-50:total:'),
    )
    expect(totalClaims.map((claim) => claim.cycleKey).sort()).toEqual(['total:1', 'total:2', 'total:3'])
    expect(outcome.achievements.filter((a) => a.id === 'sesiones-50')).toHaveLength(1)
    const third = outcome.inserted.filter((claim) => claim.claimKey === 'sesiones-50:total:3')
    expect(third).toHaveLength(1)

    const second = await evaluateAchievementClaims({
      activationLocalDate: '2026-11-01',
      workouts,
      completedSets: [],
      stepDays: [],
      meals: [],
      stats: emptyStats({ workoutCount: 150 }),
      collectibles: [],
    })
    expect(second.inserted).toEqual([])
    expect(second.achievements).toEqual([])
  })

  it('bootstrap legacy escribe activación y claims sin UI', async () => {
    await metaRepo.setJson(UNLOCKED_ACHIEVEMENTS_KEY, ['inaugural'])
    await metaRepo.setJson(ACHIEVEMENT_COUNTS_KEY, { inaugural: 1 })

    const result = await bootstrapAchievementClaims('2026-12-06')

    expect(result).toEqual({
      activationLocalDate: '2026-12-06',
      inserted: 1,
      reusedActivation: false,
    })
    const claims = await achievementClaimRepo.getAll()
    expect(claims.map((claim) => claim.claimKey)).toEqual(['inaugural:once'])
  })
})
