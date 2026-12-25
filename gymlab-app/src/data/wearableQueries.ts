// Consultas de wearables (Fase 161 T4): arman el resumen para la pantalla de
// Wearables y el bloque de pulso del detalle sin que los componentes toquen Dexie.
import { metaRepo } from '@/data/repositories/facades/meta'
import { workoutRepo } from '@/data/repositories/facades/workouts'
import { wearableRepo, type WearableRepository } from '@/data/repositories/facades/wearables'
import type { MetaRepository, WorkoutRepository } from '@/data/repositories/types'
import { META_KEYS } from '@/domain/metaKeys'
import {
  buildWearablesOverview,
  labelForSource,
  watchSessionForWorkout,
  watchSessionFromRecord,
  type WearableHeartRatePoint,
  type WearableWatchSession,
  type WearablesOverviewData,
  type WorkoutHeartRateRecord,
} from '@/domain/wearables'
import { getWearableBridge } from './wearableBridge'

const LAST_SYNC_KEY = META_KEYS.wearableLastSyncAt

export interface WorkoutHeartRateView {
  heartRate:
    | (Pick<
        WorkoutHeartRateRecord,
        | 'workoutUid'
        | 'source'
        | 'avgBpm'
        | 'maxBpm'
        | 'sampleCount'
        | 'coveredMinutes'
        | 'curveKind'
        | 'points'
      > & { sourceLabel: string })
    | null
  watchCalories: number | null
  watchSession: (WearableWatchSession & { sourceLabel: string }) | null
}

export interface WearableQueryDeps {
  repo?: WearableRepository
  workouts?: Pick<WorkoutRepository, 'getAll' | 'getById'>
  meta?: Pick<MetaRepository, 'getJson'>
  getLabels?: (sources: string[]) => Promise<Record<string, string>>
}

const uniqueSources = (sources: Array<string | null | undefined>): string[] =>
  [...new Set(sources.filter((source): source is string => typeof source === 'string' && source !== ''))].sort()

const defaultGetLabels = async (sources: string[]): Promise<Record<string, string>> => {
  const unique = uniqueSources(sources)
  if (unique.length === 0) return {}
  try {
    const bridge = await getWearableBridge()
    const labels = await bridge.getSourceLabels(unique)
    const out: Record<string, string> = {}
    for (const source of unique) out[source] = labelForSource(labels, source)
    return out
  } catch {
    return Object.fromEntries(unique.map((source) => [source, source]))
  }
}

const EMPTY_VIEW: WorkoutHeartRateView = {
  heartRate: null,
  watchCalories: null,
  watchSession: null,
}

const resolveDeps = (overrides: WearableQueryDeps) => ({
  repo: overrides.repo ?? wearableRepo,
  workouts: overrides.workouts ?? workoutRepo,
  meta: overrides.meta ?? metaRepo,
  getLabels: overrides.getLabels ?? defaultGetLabels,
})

export const loadWearablesOverview = async (
  overrides: WearableQueryDeps = {},
): Promise<WearablesOverviewData> => {
  const deps = resolveDeps(overrides)
  const [days, sessionRows, heartRates, workouts, lastRaw] = await Promise.all([
    deps.repo.getAllDays(),
    deps.repo.getAllSessions(),
    deps.repo.getAllHeartRates(),
    deps.workouts.getAll(),
    deps.meta.getJson<string>(LAST_SYNC_KEY, ''),
  ])
  const sources = uniqueSources([
    ...days.flatMap((day) => [day.sleepSource, day.restingHeartRateSource]),
    ...sessionRows.map((session) => session.source),
    ...heartRates.map((row) => row.source),
  ])
  const labels = await deps.getLabels(sources)
  return buildWearablesOverview({
    workouts,
    heartRates,
    days,
    sessions: sessionRows,
    labels,
    lastUpdatedAt: typeof lastRaw === 'string' && lastRaw !== '' ? lastRaw : null,
  })
}

export const loadWorkoutHeartRate = async (
  workoutId: number,
  overrides: WearableQueryDeps = {},
): Promise<WorkoutHeartRateView> => {
  const deps = resolveDeps(overrides)
  const workout = await deps.workouts.getById(workoutId)
  if (!workout) return EMPTY_VIEW
  const [heartRate, sessionRows] = await Promise.all([
    workout.uid ? deps.repo.getHeartRateByWorkoutUid(workout.uid) : Promise.resolve(undefined),
    deps.repo.getAllSessions(),
  ])
  const sessions = sessionRows.map(watchSessionFromRecord)
  const watch = watchSessionForWorkout(workout, sessions)
  const sources = uniqueSources([heartRate?.source, watch?.source])
  const labels = sources.length > 0 ? await deps.getLabels(sources) : {}
  const watchSession = watch
    ? { ...watch, sourceLabel: labelForSource(labels, watch.source) }
    : null
  if (!heartRate) {
    return { heartRate: null, watchCalories: watchSession?.calories ?? null, watchSession }
  }
  const points: WearableHeartRatePoint[] = heartRate.points
  return {
    heartRate: {
      workoutUid: heartRate.workoutUid,
      source: heartRate.source,
      avgBpm: heartRate.avgBpm,
      maxBpm: heartRate.maxBpm,
      sampleCount: heartRate.sampleCount,
      ...(heartRate.coveredMinutes !== undefined
        ? { coveredMinutes: heartRate.coveredMinutes }
        : {}),
      curveKind: heartRate.curveKind,
      points,
      sourceLabel: labelForSource(labels, heartRate.source),
    },
    watchCalories: watchSession?.calories ?? null,
    watchSession,
  }
}
