// Repositorio Dexie de wearables (Fase 161 T4): datos de salud local-first. Las tres
// tablas son del dispositivo y de la copia de seguridad: no participan del sync.
import type { Table } from 'dexie'
import { db } from './db'
import { compareHeartRateQuality } from '@/domain/heartRateQuality'
import type {
  WearableDayRecord,
  WearableSessionRecord,
  WorkoutHeartRateRecord,
} from '@/domain/wearables'

export interface WearableDayPatch {
  localDate: string
  sleepStartMs?: number | null
  sleepEndMs?: number | null
  sleepAsleepMinutes?: number | null
  sleepSource?: string | null
  restingHeartRate?: number | null
  restingHeartRateAt?: number | null
  restingHeartRateSource?: string | null
}

export type WearableSessionInput = Omit<WearableSessionRecord, 'id' | 'updatedAt'>
export type WorkoutHeartRateInput = Omit<WorkoutHeartRateRecord, 'id' | 'updatedAt'>

export interface WearableRepository {
  getAllDays(): Promise<WearableDayRecord[]>
  getDay(localDate: string): Promise<WearableDayRecord | undefined>
  getDaysRange(from: string, to: string): Promise<WearableDayRecord[]>
  getAllSessions(): Promise<WearableSessionRecord[]>
  getSessionByKey(sessionKey: string): Promise<WearableSessionRecord | undefined>
  getAllHeartRates(): Promise<WorkoutHeartRateRecord[]>
  getHeartRateByWorkoutUid(workoutUid: string): Promise<WorkoutHeartRateRecord | undefined>
  upsertDays(patches: readonly WearableDayPatch[]): Promise<number>
  upsertSessions(sessions: readonly WearableSessionInput[]): Promise<number>
  upsertHeartRates(rows: readonly WorkoutHeartRateInput[]): Promise<number>
  deleteHeartRateByWorkoutUid(workoutUid: string): Promise<void>
  deleteHeartRateByWorkoutUids(workoutUids: readonly string[]): Promise<void>
}

const SLEEP_FIELDS = [
  'sleepStartMs',
  'sleepEndMs',
  'sleepAsleepMinutes',
  'sleepSource',
] as const
const RESTING_FIELDS = [
  'restingHeartRate',
  'restingHeartRateAt',
  'restingHeartRateSource',
] as const

const normalizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalizeValue)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const item = (value as Record<string, unknown>)[key]
      if (item === undefined) continue
      out[key] = normalizeValue(item)
    }
    return out
  }
  return value
}

const contentKey = (row: Record<string, unknown>): string => {
  const { id: _id, updatedAt: _updatedAt, ...rest } = row
  return JSON.stringify(normalizeValue(rest))
}

const maxIdOf = async <T extends { id: number }>(table: unknown): Promise<number> => {
  const last = await (table as Table<T, number>).orderBy('id').last()
  return last?.id ?? 0
}

const hasOwn = (row: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(row, key)

const emptyDay = (id: number, localDate: string, updatedAt: string): WearableDayRecord => ({
  id,
  localDate,
  sleepStartMs: null,
  sleepEndMs: null,
  sleepAsleepMinutes: null,
  sleepSource: null,
  restingHeartRate: null,
  restingHeartRateAt: null,
  restingHeartRateSource: null,
  updatedAt,
})

const alphabetic = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const copyFields = (
  target: WearableDayRecord,
  source: WearableDayRecord,
  fields: readonly (keyof WearableDayRecord)[],
): void => {
  for (const field of fields) {
    ;(target as unknown as Record<string, unknown>)[field] = source[field]
  }
}

const mergeDayPatch = (
  base: WearableDayRecord,
  patch: WearableDayPatch,
  updatedAt: string,
): WearableDayRecord => {
  const next: WearableDayRecord = { ...base, updatedAt }
  // Un null/ausente nunca borra un valor conocido; el grupo se compara con la
  // regla de dominio (sueño más largo / último registro de reposo del día).
  for (const field of [...SLEEP_FIELDS, ...RESTING_FIELDS]) {
    if (hasOwn(patch, field)) {
      const value = patch[field]
      if (value !== undefined && value !== null) {
        ;(next as unknown as Record<string, unknown>)[field] = value
      }
    }
  }

  const incomingSleep =
    hasOwn(patch, 'sleepAsleepMinutes') && patch.sleepAsleepMinutes !== undefined
      ? patch.sleepAsleepMinutes
      : null
  if (incomingSleep !== null && base.sleepAsleepMinutes !== null) {
    const incomingSource =
      (hasOwn(patch, 'sleepSource') && patch.sleepSource) || base.sleepSource || ''
    const baseSource = base.sleepSource ?? ''
    const worse =
      incomingSleep < base.sleepAsleepMinutes ||
      (incomingSleep === base.sleepAsleepMinutes &&
        alphabetic(incomingSource, baseSource) > 0)
    if (worse) copyFields(next, base, SLEEP_FIELDS)
  }

  const incomingAt =
    hasOwn(patch, 'restingHeartRateAt') && patch.restingHeartRateAt !== undefined
      ? patch.restingHeartRateAt
      : null
  const incomingBpm =
    hasOwn(patch, 'restingHeartRate') && patch.restingHeartRate !== undefined
      ? patch.restingHeartRate
      : null
  if (base.restingHeartRateAt !== null) {
    if (incomingAt !== null) {
      const incomingSource =
        (hasOwn(patch, 'restingHeartRateSource') && patch.restingHeartRateSource) ||
        base.restingHeartRateSource ||
        ''
      const baseSource = base.restingHeartRateSource ?? ''
      const worse =
        incomingAt < base.restingHeartRateAt ||
        (incomingAt === base.restingHeartRateAt && alphabetic(incomingSource, baseSource) > 0)
      if (worse) copyFields(next, base, RESTING_FIELDS)
    } else if (incomingBpm !== null) {
      // Un bpm sin instante no prueba ser más reciente que el registro guardado.
      copyFields(next, base, RESTING_FIELDS)
    }
  }
  return next
}

const dayHasData = (row: WearableDayRecord): boolean =>
  row.sleepAsleepMinutes !== null || row.restingHeartRate !== null

export const wearableRepo: WearableRepository = {
  getAllDays: () => db.wearableDays.orderBy('localDate').toArray(),
  getDay: (localDate) => db.wearableDays.where('localDate').equals(localDate).first(),
  getDaysRange: (from, to) =>
    db.wearableDays.where('localDate').between(from, to, true, true).toArray(),
  getAllSessions: () => db.wearableSessions.orderBy('startMs').toArray(),
  getSessionByKey: (sessionKey) =>
    db.wearableSessions.where('sessionKey').equals(sessionKey).first(),
  getAllHeartRates: () => db.workoutHeartRates.toArray(),
  getHeartRateByWorkoutUid: (workoutUid) =>
    db.workoutHeartRates.where('workoutUid').equals(workoutUid).first(),

  upsertDays: async (patches) => {
    if (patches.length === 0) return 0
    return db.transaction('rw', db.wearableDays, async () => {
      const combined = new Map<string, WearableDayPatch>()
      for (const patch of patches) {
        const previous = combined.get(patch.localDate) ?? { localDate: patch.localDate }
        combined.set(patch.localDate, { ...previous, ...patch })
      }
      const dates = [...combined.keys()]
      const existing = await db.wearableDays.where('localDate').anyOf(dates).toArray()
      const byDate = new Map(existing.map((row) => [row.localDate, row]))
      let nextId = await maxIdOf<WearableDayRecord>(db.wearableDays)
      const now = new Date().toISOString()
      const writes: WearableDayRecord[] = []
      for (const [localDate, patch] of combined) {
        const current = byDate.get(localDate)
        if (current) {
          const next = mergeDayPatch(current, patch, now)
          if (contentKey(next as unknown as Record<string, unknown>) === contentKey(current as unknown as Record<string, unknown>)) {
            continue
          }
          writes.push(next)
          continue
        }
        nextId += 1
        const created = mergeDayPatch(emptyDay(nextId, localDate, now), patch, now)
        if (!dayHasData(created)) continue
        writes.push(created)
      }
      if (writes.length > 0) {
        await (db.wearableDays as unknown as Table<WearableDayRecord, number>).bulkPut(writes)
      }
      return writes.length
    })
  },

  upsertSessions: async (sessions) => {
    if (sessions.length === 0) return 0
    return db.transaction('rw', db.wearableSessions, async () => {
      const unique = new Map<string, WearableSessionInput>()
      for (const session of sessions) unique.set(session.sessionKey, session)
      const keys = [...unique.keys()]
      const existing = await db.wearableSessions.where('sessionKey').anyOf(keys).toArray()
      const byKey = new Map(existing.map((row) => [row.sessionKey, row]))
      let nextId = await maxIdOf<WearableSessionRecord>(db.wearableSessions)
      const now = new Date().toISOString()
      const writes: WearableSessionRecord[] = []
      for (const [key, session] of unique) {
        const current = byKey.get(key)
        // Calorías: un null transitorio o sin permiso no borra lo ya conocido.
        const calories =
          session.calories === null ? (current?.calories ?? null) : session.calories
        const candidate: WearableSessionRecord = current
          ? { ...current, ...session, calories, updatedAt: now }
          : { ...session, calories, id: ++nextId, updatedAt: now }
        if (
          current &&
          contentKey(candidate as unknown as Record<string, unknown>) ===
            contentKey(current as unknown as Record<string, unknown>)
        ) {
          continue
        }
        writes.push(candidate)
      }
      if (writes.length > 0) {
        await (db.wearableSessions as unknown as Table<WearableSessionRecord, number>).bulkPut(
          writes,
        )
      }
      return writes.length
    })
  },

  upsertHeartRates: async (rows) => {
    if (rows.length === 0) return 0
    return db.transaction('rw', db.workoutHeartRates, async () => {
      const unique = new Map<string, WorkoutHeartRateInput>()
      for (const row of rows) unique.set(row.workoutUid, row)
      const uids = [...unique.keys()]
      const existing = await db.workoutHeartRates.where('workoutUid').anyOf(uids).toArray()
      const byUid = new Map(existing.map((row) => [row.workoutUid, row]))
      let nextId = await maxIdOf<WorkoutHeartRateRecord>(db.workoutHeartRates)
      const now = new Date().toISOString()
      const writes: WorkoutHeartRateRecord[] = []
      for (const [uid, row] of unique) {
        const current = byUid.get(uid)
        // F161 T8b: entre fuentes gana la que cubre más minutos distintos de la
        // sesión; empate por muestras. Filas legacy sin coveredMinutes comparan por
        // muestras como antes. Una relectura más pobre no pisa a la mejor.
        if (current && compareHeartRateQuality(row, current) < 0) continue
        const candidate: WorkoutHeartRateRecord = current
          ? { ...current, ...row, updatedAt: now }
          : { ...row, id: ++nextId, updatedAt: now }
        if (
          current &&
          contentKey(candidate as unknown as Record<string, unknown>) ===
            contentKey(current as unknown as Record<string, unknown>)
        ) {
          continue
        }
        writes.push(candidate)
      }
      if (writes.length > 0) {
        await (db.workoutHeartRates as unknown as Table<WorkoutHeartRateRecord, number>).bulkPut(
          writes,
        )
      }
      return writes.length
    })
  },

  deleteHeartRateByWorkoutUid: async (workoutUid) => {
    await db.workoutHeartRates.where('workoutUid').equals(workoutUid).delete()
  },

  deleteHeartRateByWorkoutUids: async (workoutUids) => {
    if (workoutUids.length === 0) return
    await db.workoutHeartRates.where('workoutUid').anyOf([...workoutUids]).delete()
  },
}
