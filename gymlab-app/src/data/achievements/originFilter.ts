// F150 T4b (S9 D3, L9): origen de las filas para logros. Los logros se evalúan
// siempre con toda la cuenta; si hay marcas remotas se evalúa además solo con
// las filas remotas para no volver a reclamar lo que ya viene de otro teléfono.
// Módulo cargado de forma diferida desde claimsWriter para no crecer la entrada.
import { recordIdentity } from '@/domain/recordIdentity'
import { localDateOf } from '@/domain/dates'
import { calcStreak } from '@/domain/streak'
import {
  daysSinceFirstWorkout,
  daysSinceFirstWorkoutTotal,
  deriveAchievementStatsCore,
  deriveAchievementStatsSteps,
  type AchievementStats,
} from '@/domain/achievementProgress'
import {
  evaluateClaimCandidates,
  type AchievementClaimCandidate,
} from '@/domain/achievementClaims'
import { rebuildPrsAndVolumes } from '@/data/migrations/rebuildPrsAndVolumes'
import { loadRemoteOriginMap, isRemoteOriginated } from './originStore'
import type {
  BodyWeightEntry,
  DailyStepsEntry,
  ExerciseCategory,
  MealEntry,
  MuscleGroup,
  Workout,
  WorkoutSet,
} from '@/domain/types'
import type { Collectible } from '@/domain/achievementCollectibles'

export interface FilterableSnapshot {
  activationLocalDate: string
  workouts: Workout[]
  completedSets: WorkoutSet[]
  stepDays: DailyStepsEntry[]
  meals: MealEntry[]
  stats: AchievementStats
  collectibles: Collectible[]
  bodyWeights?: BodyWeightEntry[]
  exerciseCategories?: ReadonlyMap<number, ExerciseCategory>
  exerciseMuscles?: ReadonlyMap<number, MuscleGroup>
}

const isRemoteRow = (
  origins: Map<string, string>,
  table: string,
  row: unknown,
): boolean => {
  if (!row || typeof row !== 'object') return false
  const rec = row as Record<string, unknown>
  const key = recordIdentity(table, rec)
  if (!key) return false
  return isRemoteOriginated(origins, table, key, rec.updatedAt)
}

export const loadOriginMapSafe = async (): Promise<Map<string, string>> => {
  try {
    return await loadRemoteOriginMap()
  } catch {
    return new Map()
  }
}

// Recalcula stats con SOLO las filas que vinieron de otro teléfono, usando los
// mismos mapas de catálogo/guías que la evaluación completa. Las fotos no
// viajan (decisión de syncableTables), así que el remoto no aporta fotos.
export const buildRemoteOnlySnapshot = (
  snapshot: FilterableSnapshot,
  origins: Map<string, string>,
  now: Date,
): FilterableSnapshot => {
  const workouts = snapshot.workouts.filter((row) => isRemoteRow(origins, 'workouts', row))
  const completedSets = snapshot.completedSets.filter((row) =>
    isRemoteRow(origins, 'workoutSets', row),
  )
  const stepDays = snapshot.stepDays.filter((row) => isRemoteRow(origins, 'dailySteps', row))
  const meals = snapshot.meals.filter((row) => isRemoteRow(origins, 'mealEntries', row))
  const bodyWeights = (snapshot.bodyWeights ?? []).filter((row) =>
    isRemoteRow(origins, 'bodyWeight', row),
  )
  const prs = rebuildPrsAndVolumes(completedSets).prs
  const streak = calcStreak(workouts.map(localDateOf))
  const exerciseCategories = snapshot.exerciseCategories ?? new Map()
  const prsForDomain = prs as unknown as Parameters<typeof deriveAchievementStatsCore>[0]['prs']
  const core = deriveAchievementStatsCore({
    workouts,
    prs: prsForDomain,
    completedSets,
    exerciseCategories,
    guideCount: snapshot.stats.guideCount,
    streak,
    now,
    meals,
    bodyWeights,
    photoCount: 0,
  })
  const steps = deriveAchievementStatsSteps({
    workouts,
    prs: prsForDomain,
    completedSets,
    stepDays,
    exerciseCategories,
    ...(snapshot.exerciseMuscles ? { exerciseMuscles: snapshot.exerciseMuscles } : {}),
  })
  return {
    ...snapshot,
    workouts,
    completedSets,
    stepDays,
    meals,
    bodyWeights,
    stats: { ...core, ...steps },
  }
}

interface Stamp {
  activity: number
  updated: number
}

const parseTime = (value: string | null): number => {
  if (!value) return Number.NaN
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? Date.parse(`${value}T00:00:00.000Z`)
    : Date.parse(value)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

const stampOf = (table: string, row: unknown): Stamp | null => {
  if (!row || typeof row !== 'object') return null
  const rec = row as Record<string, unknown>
  const pick = (...fields: string[]): string | null => {
    for (const field of fields) {
      const value = rec[field]
      if (typeof value === 'string' && value !== '') return value
    }
    return null
  }
  let raw: string | null = null
  if (table === 'workouts') raw = pick('startedAt', 'finishedAt', 'localDate')
  else if (table === 'workoutSets') raw = pick('createdAt', 'updatedAt')
  else if (table === 'dailySteps') raw = pick('localDate', 'syncedAt', 'updatedAt')
  else if (table === 'mealEntries') raw = pick('localDate', 'createdAt', 'updatedAt')
  else raw = pick('localDate', 'createdAt', 'updatedAt')
  const activity = parseTime(raw)
  if (!Number.isFinite(activity)) return null
  const updated = parseTime(pick('updatedAt'))
  return { activity, updated: Number.isFinite(updated) ? updated : 0 }
}

const newerStamp = (stamp: Stamp, current: Stamp | null): boolean => {
  if (!current) return true
  if (stamp.activity !== current.activity) return stamp.activity > current.activity
  return stamp.updated > current.updated
}

const CONTRIBUTING: ReadonlyArray<{
  table: string
  rows: (snapshot: FilterableSnapshot) => readonly unknown[]
}> = [
  { table: 'workouts', rows: (s) => s.workouts },
  { table: 'workoutSets', rows: (s) => s.completedSets },
  { table: 'dailySteps', rows: (s) => s.stepDays },
  { table: 'mealEntries', rows: (s) => s.meals },
  { table: 'bodyWeight', rows: (s) => s.bodyWeights ?? [] },
]

// La actividad contribuyente más reciente manda la celebración: si lo último
// que sumó a los logros pasó en este teléfono, se celebra; si vino de otro, el
// claim se guarda igual pero en silencio.
export const isLatestContributingActivityLocal = (
  snapshot: FilterableSnapshot,
  origins: Map<string, string>,
): boolean => {
  let latestLocal: Stamp | null = null
  let latestRemote: Stamp | null = null
  for (const { table, rows } of CONTRIBUTING) {
    for (const row of rows(snapshot)) {
      const stamp = stampOf(table, row)
      if (!stamp) continue
      if (isRemoteRow(origins, table, row)) {
        if (newerStamp(stamp, latestRemote)) latestRemote = stamp
      } else if (newerStamp(stamp, latestLocal)) {
        latestLocal = stamp
      }
    }
  }
  if (!latestRemote) return true
  if (!latestLocal) return false
  if (latestLocal.activity !== latestRemote.activity) {
    return latestLocal.activity > latestRemote.activity
  }
  return latestLocal.updated >= latestRemote.updated
}


export interface RemoteExclusionInput {
  snapshot: FilterableSnapshot
  now: Date
  cumulativeBase: Record<string, number>
  policyActivation: Record<string, string>
  prBase: Record<string, number>
  activationLocalDate: string
  todayLocalDate: string
  candidates: AchievementClaimCandidate[]
}

// Descarta los candidatos que las filas remotas ya cumplen solas y decide si
// la última actividad contribuyente fue local (se celebra) o remota (silencio).
export const excludeRemoteSatisfied = async ({
  snapshot,
  now,
  cumulativeBase,
  policyActivation,
  prBase,
  activationLocalDate,
  todayLocalDate,
  candidates,
}: RemoteExclusionInput): Promise<{
  candidates: AchievementClaimCandidate[]
  celebrate: boolean
}> => {
  const origins = await loadOriginMapSafe()
  if (origins.size === 0) return { candidates, celebrate: true }
  const remote = buildRemoteOnlySnapshot(snapshot, origins, now)
  const remoteFreshStats = {
    ...remote.stats,
    daysSinceFirstWorkout: daysSinceFirstWorkout(remote.workouts, now),
    daysSinceFirstWorkoutTotal: daysSinceFirstWorkoutTotal(remote.workouts, now),
  }
  const remoteKeys = new Set(
    evaluateClaimCandidates({
      workouts: remote.workouts,
      completedSets: remote.completedSets,
      stepDays: remote.stepDays,
      meals: remote.meals,
      stats: remoteFreshStats,
      cumulativeBase,
      policyActivation,
      prBase,
      activationLocalDate,
      todayLocalDate,
    }).map((candidate) => candidate.claimKey),
  )
  return {
    candidates: candidates.filter((candidate) => !remoteKeys.has(candidate.claimKey)),
    celebrate: isLatestContributingActivityLocal(snapshot, origins),
  }
}
