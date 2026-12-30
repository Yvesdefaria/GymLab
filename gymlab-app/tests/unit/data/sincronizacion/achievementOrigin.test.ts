// Propósito: Origen de los datos para logros y avisos (S9 D3, L9): los logros se evalúan con toda la cuenta, se descuenta lo que solo cumplen los datos remotos, se celebra solo si la última actividad es local y la descarga vacía no cambia nada.
// Cubre: F150 U5 T4b (S8, S9 D3, diseño §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/achievementOrigin.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { achievementClaimRepo } from '@/data/repositories/facades/achievements'
import { metaRepo } from '@/data/repositories/facades/meta'
import { evaluateAchievementClaims } from '@/data/achievements/claimsWriter'
import type { AchievementStats } from '@/domain/achievementProgress'
import {
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_CUMULATIVE_BASE_KEY,
  ACHIEVEMENT_PR_BASE_KEY,
} from '@/domain/achievementKeys'
import type { Workout, WorkoutSet } from '@/domain/types'
import { checkTriggers } from '@/domain/notifications'
import { DEFAULT_SETTINGS } from '@/domain/settings'
import { localDateOf } from '@/domain/dates'
import { workoutRepo } from '@/data/repositories/facades/workouts'
import { streakFromWorkouts } from '@/hooks/useStreak'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { T0, nextUid, openAccount, pullTo, server } from '../../../helpers/sincronizacion/pullFixtures'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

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

const workout = (
  id: number,
  uid: string,
  localDate: string,
  updatedAt?: string,
  notes = '',
): Workout => ({
  id,
  uid,
  startedAt: `${localDate}T10:00:00.000Z`,
  finishedAt: `${localDate}T11:00:00.000Z`,
  routineId: null,
  routineDayId: null,
  localDate,
  notes,
  ...(updatedAt ? { updatedAt } : {}),
})

const markRemote = async (table: string, key: string, updatedAt: string): Promise<void> => {
  await db.table('syncState').put({
    key: `origin:${table}:${encodeURIComponent(key)}`,
    remoteUpdatedAt: updatedAt,
  } as never)
}

const snapshot = (
  workouts: Workout[],
  extra: Partial<{
    completedSets: WorkoutSet[]
    stats: Partial<AchievementStats>
  }> = {},
) => ({
  activationLocalDate: '2026-11-01',
  workouts,
  completedSets: extra.completedSets ?? [],
  stepDays: [],
  meals: [],
  stats: emptyStats({ workoutCount: workouts.length, ...extra.stats }),
  collectibles: [],
})

const manyWorkouts = (
  startId: number,
  count: number,
  localDate: string,
  updatedAt: string,
  notes: string,
): Workout[] =>
  Array.from({ length: count }, (_, i) =>
    workout(startId + i, nextUid(), localDate, updatedAt, notes),
  )

beforeEach(async () => {
  setAccountsUiEnabledForTests(true)
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
  await metaRepo.setJson(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, '2026-11-01')
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await closeOpened()
})

describe('D3 · origen de los datos, no saltar una evaluación', () => {
  it('una descarga vacía seguida de un logro local lo reclama y lo celebra', async () => {
    const accountDb = await openAccount()
    const srv = server()
    const before = await accountDb.table('syncState').toArray()
    const result = await pullTo(srv, { db: accountDb }).pull()
    expect(result.status).toBe('done')
    expect(result.pages).toBeGreaterThan(0)
    const after = await accountDb.table('syncState').toArray()
    expect(after.filter((r) => String(r.key).startsWith('origin:'))).toEqual(
      before.filter((r) => String(r.key).startsWith('origin:')),
    )
    expect(await accountDb.table('workouts').count()).toBe(0)

    const localUid = nextUid()
    const outcome = await evaluateAchievementClaims(snapshot([workout(1, localUid, '2026-12-01')]))
    expect(outcome.achievements.map((a) => a.id)).toContain('inaugural')
    expect(outcome.inserted.length).toBeGreaterThan(0)
    expect((await achievementClaimRepo.getAll()).some((c) => c.claimKey === 'inaugural:once')).toBe(true)
  })

  it('un logro ganado en este teléfono durante el debounce se reclama aunque una descarga ocurra en el medio', async () => {
    const accountDb = await openAccount()
    const srv = server()
    const localUid = nextUid()
    await db.table('workouts').add({
      id: 1,
      uid: localUid,
      startedAt: '2026-12-01T10:00:00.000Z',
      finishedAt: '2026-12-01T11:00:00.000Z',
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: '',
      updatedAt: T0,
    } as never)
    // La descarga ocurre mientras el debounce de 600 ms espera.
    await pullTo(srv, { db: accountDb }).pull()
    const outcome = await evaluateAchievementClaims({
      ...snapshot([workout(1, localUid, '2026-12-01')]),
      stats: emptyStats({ workoutCount: 1 }),
    })
    expect(outcome.achievements.map((a) => a.id)).toContain('inaugural')
  })

  it('el progreso remoto nunca se celebra acá, ni en una evaluación posterior ni tras reiniciar', async () => {
    const remoteUid = nextUid()
    await db.table('workouts').add({
      id: 1,
      uid: remoteUid,
      startedAt: '2026-12-01T10:00:00.000Z',
      finishedAt: '2026-12-01T11:00:00.000Z',
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-01',
      notes: 'otro teléfono',
      updatedAt: T0,
    } as never)
    await db.table('syncState').put({
      key: `origin:workouts:${encodeURIComponent(remoteUid)}`,
      remoteUpdatedAt: T0,
    } as never)

    const first = await evaluateAchievementClaims(snapshot([workout(1, remoteUid, '2026-12-01')]))
    expect(first.inserted).toEqual([])
    expect(first.achievements).toEqual([])

    // Reinicio: se cierra y reabre la base; el origen sigue marcado.
    db.close()
    await db.open()
    const later = await evaluateAchievementClaims(snapshot([workout(1, remoteUid, '2026-12-01')]))
    expect(later.inserted).toEqual([])
    expect(later.achievements).toEqual([])
    expect(await achievementClaimRepo.getAll()).toEqual([])
  })

  it('60 remotos + 40 locales llegan a los 100 entrenos en el teléfono que hizo el último y lo celebra', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, { 'sesiones-50': 0 })
    const remote = manyWorkouts(1, 60, '2026-12-01', '2026-12-01T10:00:00.000Z', 'otro')
    const local = manyWorkouts(61, 40, '2026-12-02', '2026-12-02T10:00:00.000Z', 'este')
    for (const w of remote) await markRemote('workouts', w.uid!, w.updatedAt!)
    const outcome = await evaluateAchievementClaims(snapshot([...remote, ...local]))
    expect(outcome.inserted.map((c) => c.claimKey)).toEqual(['sesiones-50:total:2'])
    expect(outcome.achievements.map((a) => a.id)).toContain('sesiones-50')
    const claims = await achievementClaimRepo.getAll()
    expect(claims.map((c) => c.claimKey)).toEqual(['sesiones-50:total:2'])
  })

  it('los mismos 100 entrenos con el último remoto se guardan sin celebrar', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, { 'sesiones-50': 0 })
    const local = manyWorkouts(1, 40, '2026-12-01', '2026-12-02T10:00:00.000Z', 'este')
    const remote = manyWorkouts(41, 59, '2026-12-02', '2026-12-03T10:00:00.000Z', 'otro')
    const lastRemote = workout(200, nextUid(), '2026-12-03', '2026-12-04T10:00:00.000Z', 'otro')
    for (const w of [...remote, lastRemote]) await markRemote('workouts', w.uid!, w.updatedAt!)
    const outcome = await evaluateAchievementClaims(snapshot([...local, ...remote, lastRemote]))
    expect(outcome.inserted.map((c) => c.claimKey)).toEqual(['sesiones-50:total:2'])
    expect(outcome.achievements).toEqual([])
    expect(outcome.newGranted).toEqual([])
    const claims = await achievementClaimRepo.getAll()
    expect(claims.map((c) => c.claimKey)).toEqual(['sesiones-50:total:2'])
  })

  it('100 remotos solos no reclaman nada ni tras reiniciar', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, { 'sesiones-50': 0 })
    const remote = manyWorkouts(1, 100, '2026-12-01', '2026-12-01T10:00:00.000Z', 'otro')
    for (const w of remote) await markRemote('workouts', w.uid!, w.updatedAt!)
    const first = await evaluateAchievementClaims(snapshot(remote))
    expect(first.inserted).toEqual([])
    expect(first.achievements).toEqual([])
    expect(await achievementClaimRepo.getAll()).toEqual([])
    db.close()
    await db.open()
    const later = await evaluateAchievementClaims(snapshot(remote))
    expect(later.inserted).toEqual([])
    expect(later.achievements).toEqual([])
    expect(await achievementClaimRepo.getAll()).toEqual([])
  })

  it('los reclamos repetibles (:2, :3) con orígenes mezclados descuentan solo lo que cumple el remoto', async () => {
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, { 'sesiones-50': 0 })
    const remote = manyWorkouts(1, 120, '2026-12-01', '2026-12-01T10:00:00.000Z', 'otro')
    const local = manyWorkouts(121, 30, '2026-12-02', '2026-12-02T10:00:00.000Z', 'este')
    for (const w of remote) await markRemote('workouts', w.uid!, w.updatedAt!)
    const outcome = await evaluateAchievementClaims(snapshot([...remote, ...local]))
    expect(outcome.inserted.map((c) => c.claimKey)).toEqual(['sesiones-50:total:3'])
    expect(outcome.achievements.map((a) => a.id)).toContain('sesiones-50')
  })

  it('las bases con historial remoto presente se guardan con el historial completo', async () => {
    const remote = manyWorkouts(1, 60, '2026-12-01', '2026-12-01T10:00:00.000Z', 'otro')
    const local = manyWorkouts(61, 40, '2026-12-02', '2026-12-02T10:00:00.000Z', 'este')
    for (const w of remote) await markRemote('workouts', w.uid!, w.updatedAt!)
    const remoteSetUid = nextUid()
    const remoteSet: WorkoutSet = {
      id: 1,
      uid: remoteSetUid,
      workoutId: 1,
      exerciseId: 5,
      setNumber: 1,
      weightKg: 120,
      reps: 5,
      completed: true,
      createdAt: '2026-12-01T10:01:00.000Z',
      updatedAt: '2026-12-01T10:01:00.000Z',
    }
    const localSet: WorkoutSet = {
      id: 2,
      uid: nextUid(),
      workoutId: 61,
      exerciseId: 5,
      setNumber: 1,
      weightKg: 80,
      reps: 5,
      completed: true,
      createdAt: '2026-12-02T10:01:00.000Z',
      updatedAt: '2026-12-02T10:01:00.000Z',
    }
    await markRemote('workoutSets', remoteSetUid, remoteSet.updatedAt!)
    const outcome = await evaluateAchievementClaims(
      snapshot([...remote, ...local], {
        completedSets: [remoteSet, localSet],
        stats: { completedSetCount: 2 },
      }),
    )
    const storedBase = await metaRepo.getJson<Record<string, number>>(
      ACHIEVEMENT_CUMULATIVE_BASE_KEY,
      {},
    )
    expect(storedBase['sesiones-50']).toBe(100)
    const storedPrBase = await metaRepo.getJson<Record<string, number>>(ACHIEVEMENT_PR_BASE_KEY, {})
    expect(storedPrBase['5']).toBe(120)
    expect(outcome.inserted).toEqual([])
  })

  it('una descarga vacía no salta el aviso de inactividad siguiente', async () => {
    // No usa el epoch global: la comprobación se decide por los datos locales.
    const accountDb = await openAccount()
    const srv = server()
    await pullTo(srv, { db: accountDb }).pull()
    const settings = {
      ...DEFAULT_SETTINGS,
      notificationsEnabled: true,
      streakReminder: true,
      inactivityReminder: true,
    }
    const lastWorkout = new Date()
    lastWorkout.setDate(lastWorkout.getDate() - 5)
    const pending = checkTriggers(settings, lastWorkout, 0, null)
    expect(pending.some((n) => n.trigger === 'inactivity')).toBe(true)
  })

  it('entrenar ayer en el otro teléfono no dispara inactividad ni racha', async () => {
    const now = new Date()
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    const old = new Date(now)
    old.setDate(old.getDate() - 5)
    const format = (d: Date): string =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const remoteUid = nextUid()
    const remote = workout(1, remoteUid, format(yesterday), T0, 'otro')
    const localOld = workout(2, nextUid(), format(old), T0, 'este')
    await db.table('workouts').bulkAdd([
      { ...remote, startedAt: `${format(yesterday)}T10:00:00.000Z`, finishedAt: `${format(yesterday)}T11:00:00.000Z` },
      { ...localOld, startedAt: `${format(old)}T10:00:00.000Z`, finishedAt: `${format(old)}T11:00:00.000Z` },
    ] as never[])
    await markRemote('workouts', remoteUid, T0)
    const workouts = await workoutRepo.getAll()
    expect(workouts[0]?.uid).toBe(remoteUid)
    const lastWorkoutDate = new Date(`${localDateOf(workouts[0]!)}T12:00:00`)
    const streak = streakFromWorkouts(workouts)
    const settings = {
      ...DEFAULT_SETTINGS,
      notificationsEnabled: true,
      streakReminder: true,
      inactivityReminder: true,
    }
    const pending = checkTriggers(settings, lastWorkoutDate, streak.currentStreak, null)
    expect(pending.map((n) => n.trigger)).not.toContain('inactivity')
    expect(pending.map((n) => n.trigger)).not.toContain('streak_expiring')
  })
})
