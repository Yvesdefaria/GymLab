// Sincronización wearable (Fase 161 T4): lee Health Connect según permisos, separa
// cada tipo en su propio try/catch, elige orígenes sin mezclar y persiste de forma
// idempotente. Cada tipo lleva su propio último sync (30 días al empezar o al
// renovarse el permiso; 3 días de relectura después). Nunca borra datos guardados.
import { META_KEYS } from '@/domain/metaKeys'
import type { MetaRepository, WorkoutRepository } from '@/data/repositories/types'
import type { WearableRepository } from '@/data/repositories/facades/wearables'
import {
  nextSyncRange,
  normalizeWatchSessions,
  selectRestingHeartRateByDay,
  selectSleepByNight,
  statusFromPermissions,
  summarizeWorkoutHeartRate,
  workoutHeartRateWindow,
  type WearableDataType,
  type WearableHealthStatus,
  type WearableOutcome,
  type WearablePermissions,
  type WearableStatus,
  type WearableSyncRange,
} from '@/domain/wearables'
import type { Workout } from '@/domain/types'
import type { WearableBridge } from './wearableBridge'

export const WEARABLE_LAST_SYNC_META_KEY = META_KEYS.wearableLastSyncAt
export const WEARABLE_LAST_SYNC_BY_TYPE_META_KEY = META_KEYS.wearableLastSyncByType

export type WearableWritableKind = Exclude<WearableDataType, 'calories'>

export interface WearableWritten {
  heartRate: number
  sleep: number
  restingHeartRate: number
  exercise: number
}

export interface WearableSyncResult {
  status: WearableStatus
  outcomes: Record<WearableDataType, WearableOutcome>
  written: WearableWritten
  permissions: WearablePermissions
  range: WearableSyncRange | null
  lastSyncAt: string | null
}

export const WEARABLE_DATA_TYPES: readonly WearableDataType[] = [
  'heartRate',
  'sleep',
  'restingHeartRate',
  'exercise',
  'calories',
]

export type WearableLastSyncByType = Partial<Record<WearableDataType, string>>

export const emptyPermissions = (): WearablePermissions => ({
  heartRate: false,
  sleep: false,
  restingHeartRate: false,
  exercise: false,
  calories: false,
})

export const outcomesWith = (
  outcome: WearableOutcome,
): Record<WearableDataType, WearableOutcome> => ({
  heartRate: outcome,
  sleep: outcome,
  restingHeartRate: outcome,
  exercise: outcome,
  calories: outcome,
})

export const emptyWritten = (): WearableWritten => ({
  heartRate: 0,
  sleep: 0,
  restingHeartRate: 0,
  exercise: 0,
})

export interface WearableSyncDataDeps {
  bridge: WearableBridge
  repo: WearableRepository
  workouts: Pick<WorkoutRepository, 'getAll'>
  meta: Pick<MetaRepository, 'getJson' | 'setJson'>
  nowMs: number
}

const hasAnyPermission = (granted: WearablePermissions): boolean =>
  granted.heartRate ||
  granted.sleep ||
  granted.restingHeartRate ||
  granted.exercise ||
  granted.calories

const outcomeUnavailable = (
  status: WearableStatus,
  granted: WearablePermissions,
): WearableSyncResult => ({
  status,
  outcomes: outcomesWith('noPermission'),
  written: emptyWritten(),
  permissions: { ...granted },
  range: null,
  lastSyncAt: null,
})

const cleanLastSyncMap = (map: WearableLastSyncByType): WearableLastSyncByType => {
  const out: WearableLastSyncByType = {}
  for (const type of WEARABLE_DATA_TYPES) {
    const value = map[type]
    if (typeof value === 'string' && value !== '') out[type] = value
  }
  return out
}

const readLastSyncMap = async (
  meta: Pick<MetaRepository, 'getJson'>,
): Promise<WearableLastSyncByType> => {
  const raw = await meta.getJson<unknown>(WEARABLE_LAST_SYNC_BY_TYPE_META_KEY, {})
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const source = raw as Record<string, unknown>
  const parsed: WearableLastSyncByType = {}
  for (const type of WEARABLE_DATA_TYPES) {
    const value = source[type]
    if (typeof value === 'string' && value !== '') parsed[type] = value
  }
  return parsed
}

const unionRanges = (ranges: readonly WearableSyncRange[]): WearableSyncRange | null => {
  if (ranges.length === 0) return null
  const startMs = Math.min(...ranges.map((range) => range.startMs))
  const endMs = Math.max(...ranges.map((range) => range.endMs))
  const kind = ranges.some((range) => range.kind === 'first') ? 'first' : 'incremental'
  return { startMs, endMs, kind }
}

interface WorkoutWindow {
  workout: Workout
  startMs: number
  endMs: number
}

interface MergedWindow {
  startMs: number
  endMs: number
  workouts: Workout[]
}

const mergeWorkoutWindows = (items: readonly WorkoutWindow[]): MergedWindow[] => {
  const sorted = [...items].sort(
    (a, b) => a.startMs - b.startMs || a.endMs - b.endMs || a.workout.id - b.workout.id,
  )
  const merged: MergedWindow[] = []
  for (const item of sorted) {
    const last = merged[merged.length - 1]
    if (last && item.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, item.endMs)
      last.workouts.push(item.workout)
    } else {
      merged.push({
        startMs: item.startMs,
        endMs: item.endMs,
        workouts: [item.workout],
      })
    }
  }
  return merged
}

export const syncWearableData = async (
  deps: WearableSyncDataDeps,
  health: WearableHealthStatus,
): Promise<WearableSyncResult> => {
  if (!health.available) return outcomeUnavailable('unavailable', health.granted)
  if (!hasAnyPermission(health.granted)) {
    const stored = await readLastSyncMap(deps.meta)
    if (Object.keys(stored).length > 0) {
      await deps.meta.setJson(WEARABLE_LAST_SYNC_BY_TYPE_META_KEY, {})
    }
    return outcomeUnavailable('notConnected', health.granted)
  }

  const loadedMap = await readLastSyncMap(deps.meta)
  const syncState: WearableLastSyncByType = { ...loadedMap }
  // Un permiso ausente/revocado pierde su marca: al volver a concederse relee 30 días.
  for (const type of WEARABLE_DATA_TYPES) {
    if (!health.granted[type]) delete syncState[type]
  }

  const previousVisibleRaw = await deps.meta.getJson<string>(WEARABLE_LAST_SYNC_META_KEY, '')
  const previousVisible = typeof previousVisibleRaw === 'string' ? previousVisibleRaw : ''
  const nextIso = new Date(deps.nowMs).toISOString()
  const effectiveGranted: WearablePermissions = { ...health.granted }
  const outcomes = outcomesWith('noPermission')
  const written = emptyWritten()
  const ranges: WearableSyncRange[] = []
  let anySuccessful = false

  const markSynced = (type: WearableDataType): void => {
    syncState[type] = nextIso
    anySuccessful = true
  }

  // Pulso de la sesión: ventanas acotadas por workout terminado en el rango del
  // tipo, solapadas fusionadas y leídas secuencialmente. Un fallo de ventana no
  // pierde las otras, deja el tipo en error y no avanza su marca.
  if (!effectiveGranted.heartRate) {
    delete syncState.heartRate
    outcomes.heartRate = 'noPermission'
  } else {
    const rateRange = nextSyncRange(syncState.heartRate, deps.nowMs)
    ranges.push(rateRange)
    let hrError = false
    let hrRevoked = false
    let hrAnyRows = false
    try {
      const allWorkouts = await deps.workouts.getAll()
      const selected = allWorkouts.filter((workout) => {
        if (!workout.uid || !workout.finishedAt) return false
        const finishMs = Date.parse(workout.finishedAt)
        if (!Number.isFinite(finishMs)) return false
        if (finishMs < rateRange.startMs || finishMs > rateRange.endMs) return false
        return workoutHeartRateWindow(workout) !== null
      })
      if (selected.length === 0) {
        outcomes.heartRate = 'noData'
      } else {
        const windows = mergeWorkoutWindows(
          selected.map((workout) => {
            const window = workoutHeartRateWindow(workout)!
            return { workout, startMs: window.startMs, endMs: window.endMs }
          }),
        )
        for (const window of windows) {
          try {
            const read = await deps.bridge.readHeartRate({
              startMs: window.startMs,
              endMs: window.endMs,
            })
            if (!read.granted) {
              hrRevoked = true
              break
            }
            const rows = window.workouts.flatMap((workout) => {
              const summary = summarizeWorkoutHeartRate(workout, read.samples)
              return summary ? [{ workoutUid: workout.uid!, ...summary }] : []
            })
            if (rows.length > 0) {
              written.heartRate += await deps.repo.upsertHeartRates(rows)
              hrAnyRows = true
            }
          } catch {
            hrError = true
          }
        }
        if (hrError) outcomes.heartRate = 'error'
        else if (hrRevoked) outcomes.heartRate = hrAnyRows ? 'ok' : 'noPermission'
        else outcomes.heartRate = hrAnyRows ? 'ok' : 'noData'
      }
    } catch {
      hrError = true
      outcomes.heartRate = 'error'
    }
    if (hrRevoked) {
      effectiveGranted.heartRate = false
      delete syncState.heartRate
    } else if (hrError) {
      // No avanza: conserva la marca previa para reintentar este tipo.
    } else {
      markSynced('heartRate')
    }
  }

  if (!effectiveGranted.sleep) {
    delete syncState.sleep
    outcomes.sleep = 'noPermission'
  } else {
    const range = nextSyncRange(syncState.sleep, deps.nowMs)
    ranges.push(range)
    try {
      const read = await deps.bridge.readSleep({ startMs: range.startMs, endMs: range.endMs })
      if (!read.granted) {
        effectiveGranted.sleep = false
        delete syncState.sleep
        outcomes.sleep = 'noPermission'
      } else {
        const nights = selectSleepByNight(read.sessions)
        if (nights.length === 0) {
          outcomes.sleep = 'noData'
        } else {
          written.sleep = await deps.repo.upsertDays(
            nights.map((night) => ({
              localDate: night.localDate,
              sleepStartMs: night.startMs,
              sleepEndMs: night.endMs,
              sleepAsleepMinutes: night.asleepMinutes,
              sleepSource: night.source,
            })),
          )
          outcomes.sleep = 'ok'
        }
        markSynced('sleep')
      }
    } catch {
      outcomes.sleep = 'error'
    }
  }

  if (!effectiveGranted.restingHeartRate) {
    delete syncState.restingHeartRate
    outcomes.restingHeartRate = 'noPermission'
  } else {
    const range = nextSyncRange(syncState.restingHeartRate, deps.nowMs)
    ranges.push(range)
    try {
      const read = await deps.bridge.readRestingHeartRate({
        startMs: range.startMs,
        endMs: range.endMs,
      })
      if (!read.granted) {
        effectiveGranted.restingHeartRate = false
        delete syncState.restingHeartRate
        outcomes.restingHeartRate = 'noPermission'
      } else {
        const days = selectRestingHeartRateByDay(read.records)
        if (days.length === 0) {
          outcomes.restingHeartRate = 'noData'
        } else {
          written.restingHeartRate = await deps.repo.upsertDays(
            days.map((day) => ({
              localDate: day.localDate,
              restingHeartRate: day.bpm,
              restingHeartRateAt: day.t,
              restingHeartRateSource: day.source,
            })),
          )
          outcomes.restingHeartRate = 'ok'
        }
        markSynced('restingHeartRate')
      }
    } catch {
      outcomes.restingHeartRate = 'error'
    }
  }

  if (!effectiveGranted.exercise) {
    delete syncState.exercise
    delete syncState.calories
    effectiveGranted.calories = false
    outcomes.exercise = 'noPermission'
    outcomes.calories = 'noPermission'
  } else {
    const caloriesGranted = effectiveGranted.calories
    const exerciseRange = nextSyncRange(syncState.exercise, deps.nowMs)
    const caloriesRange = caloriesGranted
      ? nextSyncRange(syncState.calories, deps.nowMs)
      : null
    const readRange: WearableSyncRange = caloriesRange
      ? {
          startMs: Math.min(exerciseRange.startMs, caloriesRange.startMs),
          endMs: Math.max(exerciseRange.endMs, caloriesRange.endMs),
          kind:
            exerciseRange.kind === 'first' || caloriesRange.kind === 'first'
              ? 'first'
              : 'incremental',
        }
      : exerciseRange
    ranges.push(readRange)
    let exerciseError = false
    let exerciseRevoked = false
    let sessionsWithCalories = false
    try {
      const read = await deps.bridge.readExerciseSessions({
        startMs: readRange.startMs,
        endMs: readRange.endMs,
      })
      if (!read.granted) {
        exerciseRevoked = true
      } else {
        const sessions = normalizeWatchSessions(read.sessions).map((session) => ({
          ...session,
          calories: caloriesGranted ? session.calories : null,
        }))
        if (sessions.length === 0) {
          outcomes.exercise = 'noData'
        } else {
          sessionsWithCalories = sessions.some((session) => session.calories !== null)
          written.exercise = await deps.repo.upsertSessions(
            sessions.map((session) => ({
              externalId: session.id,
              sessionKey: session.sessionKey,
              startMs: session.startMs,
              endMs: session.endMs,
              localDate: session.localDate,
              type: session.type,
              title: session.title,
              calories: session.calories,
              source: session.source,
            })),
          )
          outcomes.exercise = 'ok'
        }
      }
    } catch {
      exerciseError = true
    }

    if (exerciseRevoked) {
      effectiveGranted.exercise = false
      effectiveGranted.calories = false
      delete syncState.exercise
      delete syncState.calories
      outcomes.exercise = 'noPermission'
      outcomes.calories = 'noPermission'
    } else if (exerciseError) {
      outcomes.exercise = 'error'
      outcomes.calories = caloriesGranted ? 'error' : 'noPermission'
      if (!caloriesGranted) delete syncState.calories
    } else {
      markSynced('exercise')
      if (caloriesGranted) {
        markSynced('calories')
        outcomes.calories = sessionsWithCalories ? 'ok' : 'noData'
      } else {
        delete syncState.calories
        outcomes.calories = 'noPermission'
      }
    }
  }

  const nextMap = cleanLastSyncMap(syncState)
  if (JSON.stringify(nextMap) !== JSON.stringify(cleanLastSyncMap(loadedMap))) {
    await deps.meta.setJson(WEARABLE_LAST_SYNC_BY_TYPE_META_KEY, nextMap)
  }

  let lastSyncAt: string | null = previousVisible || null
  if (anySuccessful) {
    lastSyncAt = nextIso
    if (previousVisible !== nextIso) {
      await deps.meta.setJson(WEARABLE_LAST_SYNC_META_KEY, nextIso)
    }
  }

  return {
    status: statusFromPermissions({ available: true, granted: effectiveGranted }),
    outcomes,
    written,
    permissions: effectiveGranted,
    range: unionRanges(ranges),
    lastSyncAt,
  }
}
