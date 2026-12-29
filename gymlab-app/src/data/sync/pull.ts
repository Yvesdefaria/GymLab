// F150 U5: motor de bajada (sync_pull) y aplicacion de cambios remotos. Un ciclo
// pagina con cursor por tabla, aplica cada pagina en UNA transaccion marcada
// (markRemoteApplyTransaction: sin outbox, sin re-estampa de updatedAt) en orden
// padre->hijo, resuelve conflictos C7 contra la outbox viva, remapea referencias y
// reconstruye PRs solo de lo afectado. Sin disparadores ni UI.
import type { Transaction } from 'dexie'
import { FOOD_SEED } from '@/domain/nutrition'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import { isSyncedMetaKey } from '@/domain/metaKeys'
import { identityKindOf, recordIdentity } from '@/domain/recordIdentity'
import {
  SYNC_PUSH_ORDER,
  buildSyncTombstoneData,
  isLiveOutboxStatus,
  type SyncOutboxRow,
  type SyncPullRetryState,
  type SyncStateRow,
  type SyncTombstoneRow,
} from '@/domain/sync'
import {
  decideSyncPullConflict,
  normalizeSyncPullRow,
  remapSnapshotExerciseIds,
  sortSyncPullRowsForApply,
  type NormalizedSyncPullRow,
  type SyncPullCycleResult,
  type SyncPullRow,
  type SyncPullTransport,
} from '@/domain/syncPull'
import { rebuildPrsAndVolumes } from '@/data/migrations/rebuildPrsAndVolumes'
import { newUid } from '@/data/repositories/dexie/uid'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import type { WorkoutSet } from '@/domain/types'
import { markRemoteApplyTransaction } from '@/data/repositories/dexie/syncMarks'
import {
  beginRemoteApplyActivity,
  bumpRemoteApplyEpoch,
  endRemoteApplyActivity,
} from './activity'
import { startSyncCycle, type SyncEngineBaseDeps } from './runtime'
import { normalizeSyncTransportError } from './transportError'

export interface PullEngineDeps extends SyncEngineBaseDeps {
  transport?: SyncPullTransport
  pageSize?: number
  maxPages?: number
  onBlocked?: (info: { tableName: string; recordKey: string; reason: string }) => void
  // Solo para pruebas de atomicidad/cierre: corre antes de aplicar cada pagina.
  beforePageApply?: (rows: SyncPullRow[], pageIndex: number) => void | Promise<void>
}

export interface PullEngine {
  pull(): Promise<SyncPullCycleResult>
}

const DEFAULT_PAGE_SIZE = 500
const DEFAULT_MAX_PAGES = 1000
const DEFAULT_TRANSPORT: SyncPullTransport = {
  async pull(cursors, options) {
    const { pullSyncRowsWithAuthRepo } = await import('./supabaseTransport')
    return pullSyncRowsWithAuthRepo(cursors, options)
  },
}

const FOOD_SEED_IDS = new Map<string, number>(FOOD_SEED.map((food, index) => [food.foodKey, index + 1]))
const CUSTOM_ID_TABLES = new Set(['routines', 'routineDays', 'routineItems'])
const TABLES_WITH_UID_INDEX = new Set<string>(
  SYNC_PUSH_ORDER.filter((table) => table !== 'activeProgram' && table !== 'meta' && table !== 'exerciseNotes'),
)
const TABLE_ORDER = new Map<string, number>(
  SYNC_PUSH_ORDER.map((table, index) => [table, index]),
)
const RETRY_PREFIX = 'pullRetry:'

const TRANSACTION_TABLES: string[] = [
  ...new Set([
    ...SYNC_PUSH_ORDER,
    'exercises',
    'prs',
    'workoutHeartRates',
    'syncOutbox',
    'syncTombstones',
    'syncCursors',
    'syncState',
  ]),
]

type Row = Record<string, unknown>
type AnyTx = Transaction

const retryKeyOf = (tableName: string, recordKey: string): string =>
  `${RETRY_PREFIX}${encodeURIComponent(tableName)}:${encodeURIComponent(recordKey)}`

const cloneData = (value: Record<string, unknown>): Record<string, unknown> =>
  JSON.parse(JSON.stringify(value)) as Record<string, unknown>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const rawRevision = (raw: unknown): number | null => {
  if (!isRecord(raw)) return null
  const value = raw.revision
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value
  if (typeof value === 'string' && /^\d{1,18}$/.test(value)) {
    const parsed = Number(value)
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
  }
  return null
}

const tableOrder = (table: string | null): number => TABLE_ORDER.get(table ?? '') ?? SYNC_PUSH_ORDER.length

const normalizedFromRetry = (retry: SyncPullRetryState): NormalizedSyncPullRow | null => {
  if (!retry.tableName || !retry.recordKey) return null
  if (!isRecord(retry.data)) return null
  if (!retry.clientUpdatedAt) return null
  if (retry.deleted && !retry.deletedAt) return null
  if (retry.revision <= 0) return null
  return {
    tableName: retry.tableName,
    recordKey: retry.recordKey,
    ...(retry.uid ? { uid: retry.uid } : {}),
    data: retry.data,
    deleted: retry.deleted,
    deletedAt: retry.deletedAt ?? null,
    clientUpdatedAt: retry.clientUpdatedAt,
    serverUpdatedAt: retry.serverUpdatedAt ?? null,
    revision: retry.revision,
  }
}

const retryFromNormalized = (
  row: NormalizedSyncPullRow,
  kind: 'blocked' | 'remap',
  reason: string,
  firstSeenAt: string,
  updatedAt: string,
): SyncPullRetryState => ({
  tableName: row.tableName,
  recordKey: row.recordKey,
  ...(row.uid ? { uid: row.uid } : {}),
  data: row.data,
  deleted: row.deleted,
  deletedAt: row.deletedAt,
  clientUpdatedAt: row.clientUpdatedAt,
  serverUpdatedAt: row.serverUpdatedAt,
  revision: row.revision,
  reason,
  kind,
  firstSeenAt,
  updatedAt,
})

const retryFromRaw = (raw: unknown, reason: string, nowIso: string): SyncPullRetryState => {
  const rec = isRecord(raw) ? raw : {}
  const rawTable = typeof rec.table_name === 'string' && rec.table_name !== '' ? rec.table_name : '?'
  const revision = rawRevision(raw) ?? 0
  const rawKey =
    typeof rec.record_key === 'string' && rec.record_key !== ''
      ? rec.record_key
      : revision > 0
        ? `#rev:${revision}`
        : '#invalid'
  return {
    tableName: rawTable,
    recordKey: rawKey,
    ...(typeof rec.uid === 'string' && rec.uid !== '' ? { uid: rec.uid } : {}),
    ...(isRecord(rec.data) ? { data: rec.data } : {}),
    deleted: rec.deleted === true,
    deletedAt: typeof rec.deleted_at === 'string' ? rec.deleted_at : null,
    ...(typeof rec.client_updated_at === 'string' ? { clientUpdatedAt: rec.client_updated_at } : {}),
    ...(typeof rec.server_updated_at === 'string' ? { serverUpdatedAt: rec.server_updated_at } : {}),
    revision,
    reason,
    kind: 'blocked',
    firstSeenAt: nowIso,
    updatedAt: nowIso,
  }
}

const tbl = (tx: AnyTx, name: string) => tx.table(name)

const findLocalByRecordKey = async (
  tx: AnyTx,
  tableName: string,
  recordKey: string,
): Promise<Row | undefined> => {
  const table = tbl(tx, tableName)
  const kind = identityKindOf(tableName)
  let row: unknown
  switch (kind) {
    case 'uid':
      row = await table.where('uid').equals(recordKey).first()
      break
    case 'local_date':
      row = await table.where('localDate').equals(recordKey).first()
      break
    case 'singleton': {
      const rows = (await table.toArray()) as Row[]
      row = rows.find((candidate) => candidate.id === 1) ?? rows[0]
      break
    }
    case 'exercise_note': {
      const match = /^ex:(\d{1,9})$/.exec(recordKey)
      if (!match) return undefined
      row = await table.get(Number(match[1]))
      break
    }
    case 'meta_key':
      row = await table.get(recordKey)
      break
    case 'claim_key':
      row = await table.where('claimKey').equals(recordKey).first()
      break
    case 'supplement':
      if (recordKey.startsWith('seed:')) {
        const rows = (await table.toArray()) as Row[]
        row = rows.find((candidate) => recordIdentity('supplements', candidate) === recordKey)
      } else {
        row = await table.where('uid').equals(recordKey).first()
      }
      break
    default:
      return undefined
  }
  return row && typeof row === 'object' ? (row as Row) : undefined
}

const deleteLocalRow = async (
  tx: AnyTx,
  tableName: string,
  row: Row | undefined,
  recordKey: string,
): Promise<void> => {
  const key =
    tableName === 'meta'
      ? recordKey
      : tableName === 'exerciseNotes'
        ? (row?.exerciseId ?? Number(recordKey.replace(/^ex:/, '')))
        : tableName === 'profile' || tableName === 'activeProgram'
          ? (row?.id ?? 1)
          : row?.id
  if (key === undefined || key === null) return
  await tbl(tx, tableName).delete(key)
}

interface ApplyHelpers {
  tx: AnyTx
  nowIso: string
  idCaches: Map<string, number>
  foodsCache: Map<string, Row> | null
  affectedExercises: Set<number>
  onBlocked?: PullEngineDeps['onBlocked']
}

const getFoodsCache = async (h: ApplyHelpers): Promise<Map<string, Row>> => {
  if (h.foodsCache) return h.foodsCache
  const rows = (await tbl(h.tx, 'foods').toArray()) as Row[]
  const map = new Map<string, Row>()
  for (const row of rows) {
    if (typeof row.foodKey === 'string' && row.foodKey !== '') map.set(row.foodKey, row)
  }
  h.foodsCache = map
  return map
}

const nextId = async (h: ApplyHelpers, tableName: string): Promise<number> => {
  const cached = h.idCaches.get(tableName)
  if (cached !== undefined) {
    const next = cached + 1
    h.idCaches.set(tableName, next)
    return next
  }
  const last = (await tbl(h.tx, tableName).orderBy('id').last()) as Row | undefined
  const lastId = typeof last?.id === 'number' ? last.id : 0
  const floor = CUSTOM_ID_TABLES.has(tableName) ? CUSTOM_ID_BASE - 1 : 0
  const next = Math.max(floor, lastId) + 1
  h.idCaches.set(tableName, next)
  return next
}

const uidInUse = async (
  h: ApplyHelpers,
  tableName: string,
  uid: string,
  excludeId?: unknown,
): Promise<boolean> => {
  const existing = (await tbl(h.tx, tableName).where('uid').equals(uid).first()) as Row | undefined
  if (!existing) return false
  if (excludeId !== undefined && existing.id === excludeId) return false
  return true
}

const chooseUid = async (
  h: ApplyHelpers,
  tableName: string,
  kind: ReturnType<typeof identityKindOf>,
  recordKey: string,
  existing: Row | undefined,
  payloadUid: unknown,
): Promise<string> => {
  if (kind === 'uid') return recordKey
  if (existing && typeof existing.uid === 'string' && existing.uid !== '') return existing.uid
  const preferred = typeof payloadUid === 'string' && payloadUid !== '' ? payloadUid : undefined
  const candidate = preferred ?? newUid()
  if (!(await uidInUse(h, tableName, candidate, existing?.id))) return candidate
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const fresh = newUid()
    if (!(await uidInUse(h, tableName, fresh, existing?.id))) return fresh
  }
  return newUid()
}

const getOutboxEntry = async (h: ApplyHelpers, tableName: string, recordKey: string) =>
  (await tbl(h.tx, 'syncOutbox')
    .where('[tableName+recordKey]')
    .equals([tableName, recordKey])
    .first()) as SyncOutboxRow | undefined

const supersedeOutbox = async (h: ApplyHelpers, tableName: string, recordKey: string): Promise<void> => {
  const entry = await getOutboxEntry(h, tableName, recordKey)
  if (!entry || !isLiveOutboxStatus(entry.status)) return
  const next: SyncOutboxRow = { ...entry, status: 'superseded' }
  delete next.nextAttemptAt
  await tbl(h.tx, 'syncOutbox').put(next)
}

const storeTombstone = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  uid: string | undefined,
  data: Row,
  deletedAt: string,
): Promise<void> => {
  const table = tbl(h.tx, 'syncTombstones')
  const existing = (await table.get([tableName, recordKey])) as SyncTombstoneRow | undefined
  const identityData = buildSyncTombstoneData(tableName, recordKey, data)
  const previousPushedAt =
    existing && typeof existing.pushedAt === 'string' && existing.deletedAt === deletedAt
      ? existing.pushedAt
      : undefined
  const stone: SyncTombstoneRow = {
    tableName,
    recordKey,
    ...(uid ? { uid } : {}),
    deletedAt,
    ...(Object.keys(identityData).length > 0 ? { data: identityData } : {}),
    pushedAt: previousPushedAt ?? h.nowIso,
  }
  await table.put(stone)
}

interface DeleteContext {
  deletedAt: string
}

const deleteRecordWithCascade = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  existing: Row | undefined,
  remoteData: Row | undefined,
  ctx: DeleteContext,
): Promise<void> => {
  const kind = identityKindOf(tableName)
  const source = existing ?? remoteData ?? {}
  if (existing) await deleteLocalRow(h.tx, tableName, existing, recordKey)
  const uid =
    typeof existing?.uid === 'string' && existing.uid !== ''
      ? existing.uid
      : kind === 'uid'
        ? recordKey
        : typeof remoteData?.uid === 'string'
          ? remoteData.uid
          : undefined
  await storeTombstone(h, tableName, recordKey, uid, source, ctx.deletedAt)
  await supersedeOutbox(h, tableName, recordKey)
  if (!existing) return

  if (tableName === 'routines') {
    const routineId = existing.id as number
    const days = (await tbl(h.tx, 'routineDays')
      .where('routineId')
      .equals(routineId)
      .toArray()) as Row[]
    const dayIds = new Set<unknown>()
    for (const day of days) {
      dayIds.add(day.id)
      const key = recordIdentity('routineDays', day)
      if (key) await deleteRecordWithCascade(h, 'routineDays', key, day, day, ctx)
    }
    const workouts = (await tbl(h.tx, 'workouts').toArray()) as Row[]
    for (const workout of workouts) {
      const matchesRoutine = workout.routineId === routineId
      const matchesDay = dayIds.has(workout.routineDayId)
      if (!matchesRoutine && !matchesDay) continue
      const next: Row = { ...workout }
      if (matchesRoutine) {
        next.routineId = null
        next.routineDayId = null
        delete next.routineSlug
        delete next.dayIndex
      } else {
        next.routineDayId = null
        delete next.dayIndex
      }
      await tbl(h.tx, 'workouts').put(next)
    }
    const program = (await tbl(h.tx, 'activeProgram').toArray()) as Row[]
    for (const row of program) {
      if (row.routineId !== routineId) continue
      await deleteRecordWithCascade(h, 'activeProgram', '1', row, row, ctx)
    }
    return
  }
  if (tableName === 'routineDays') {
    const dayId = existing.id as number
    const items = (await tbl(h.tx, 'routineItems')
      .where('routineDayId')
      .equals(dayId)
      .toArray()) as Row[]
    for (const item of items) {
      const key = recordIdentity('routineItems', item)
      if (key) await deleteRecordWithCascade(h, 'routineItems', key, item, item, ctx)
    }
    const workouts = (await tbl(h.tx, 'workouts').toArray()) as Row[]
    for (const workout of workouts) {
      if (workout.routineDayId !== dayId) continue
      const next: Row = { ...workout, routineDayId: null }
      delete next.dayIndex
      await tbl(h.tx, 'workouts').put(next)
    }
    return
  }
  if (tableName === 'workouts') {
    const workoutId = existing.id as number
    const sets = (await tbl(h.tx, 'workoutSets')
      .where('workoutId')
      .equals(workoutId)
      .toArray()) as Row[]
    for (const set of sets) {
      if (typeof set.exerciseId === 'number') h.affectedExercises.add(set.exerciseId)
      const key = recordIdentity('workoutSets', set)
      if (key) await deleteRecordWithCascade(h, 'workoutSets', key, set, set, ctx)
    }
    const journals = (await tbl(h.tx, 'sessionJournals')
      .where('workoutId')
      .equals(workoutId)
      .toArray()) as Row[]
    for (const journal of journals) {
      const key = recordIdentity('sessionJournals', journal)
      if (key) await deleteRecordWithCascade(h, 'sessionJournals', key, journal, journal, ctx)
    }
    if (typeof existing.uid === 'string' && existing.uid !== '') {
      await tbl(h.tx, 'workoutHeartRates').where('workoutUid').equals(existing.uid).delete()
    }
  }
}

interface PreparedRow {
  data: Row
  unknownExercise?: boolean
  unknownRoutine?: boolean
  noteExerciseId?: number
}

const prepareUpsert = async (
  h: ApplyHelpers,
  row: NormalizedSyncPullRow,
): Promise<{ ok: true; prepared: PreparedRow } | { ok: false; reason: string }> => {
  const { tx } = h
  const tableName = row.tableName
  const data = cloneData(row.data)
  const kind = identityKindOf(tableName)
  delete data.exerciseSlug
  delete data.snapshotExerciseSlugs
  delete data.routineUid
  delete data.routineDayUid
  delete data.workoutUid
  delete data.id

  if (tableName === 'meta') {
    if (!isSyncedMetaKey(row.recordKey)) return { ok: false, reason: 'unknown_meta_key' }
    data.key = row.recordKey
    if (typeof data.updatedAt !== 'string' || data.updatedAt === '') data.updatedAt = row.clientUpdatedAt
    return { ok: true, prepared: { data } }
  }
  if (tableName === 'profile') {
    delete data.userId
    delete data.uid
    if (typeof data.updatedAt !== 'string' || data.updatedAt === '') data.updatedAt = row.clientUpdatedAt
    return { ok: true, prepared: { data } }
  }
  if (tableName === 'activeProgram') {
    delete data.uid
    const routineUid = row.data.routineUid
    const routineSlug = row.data.routineSlug
    if (typeof routineUid === 'string' && routineUid !== '') {
      const routine = (await tbl(tx, 'routines').where('uid').equals(routineUid).first()) as Row | undefined
      if (!routine) {
        const tomb = await tbl(tx, 'syncTombstones').get(['routines', routineUid])
        if (tomb) return { ok: false, reason: 'parent_deleted' }
        return { ok: false, reason: 'missing_parent' }
      }
      data.routineId = routine.id
      delete data.routineSlug
    } else if (typeof routineSlug === 'string' && routineSlug !== '') {
      const routines = (await tbl(tx, 'routines').where('slug').equals(routineSlug).toArray()) as Row[]
      const routine = routines.find((candidate) => candidate.isCustom !== true) ?? routines[0]
      if (!routine) return { ok: false, reason: 'missing_parent' }
      data.routineId = routine.id
    } else if (typeof data.routineId !== 'number') {
      return { ok: false, reason: 'missing_parent' }
    } else {
      const routine = await tbl(tx, 'routines').get(data.routineId)
      if (!routine) return { ok: false, reason: 'missing_parent' }
    }
    if (typeof data.updatedAt !== 'string' || data.updatedAt === '') data.updatedAt = row.clientUpdatedAt
    return { ok: true, prepared: { data } }
  }

  if (kind === 'uid' && typeof data.uid === 'string' && data.uid !== '' && data.uid !== row.recordKey) {
    return { ok: false, reason: 'invalid_data' }
  }

  switch (tableName) {
    case 'routines': {
      if (data.isCustom === false) return { ok: false, reason: 'non_syncable' }
      break
    }
    case 'routineDays': {
      const routineUid = row.data.routineUid
      if (typeof routineUid !== 'string' || routineUid === '') return { ok: false, reason: 'invalid_data' }
      const routine = (await tbl(tx, 'routines').where('uid').equals(routineUid).first()) as Row | undefined
      if (!routine) {
        const tomb = await tbl(tx, 'syncTombstones').get(['routines', routineUid])
        if (tomb) return { ok: false, reason: 'parent_deleted' }
        return { ok: false, reason: 'missing_parent' }
      }
      data.routineId = routine.id
      if (typeof row.data.basedOnDayId === 'number' && row.data.basedOnDayId < CUSTOM_ID_BASE) {
        data.basedOnDayId = row.data.basedOnDayId
      } else {
        delete data.basedOnDayId
      }
      break
    }
    case 'routineItems': {
      const dayUid = row.data.routineDayUid
      if (typeof dayUid === 'string' && dayUid !== '') {
        const day = (await tbl(tx, 'routineDays').where('uid').equals(dayUid).first()) as Row | undefined
        if (!day) {
          const tomb = await tbl(tx, 'syncTombstones').get(['routineDays', dayUid])
          if (tomb) return { ok: false, reason: 'parent_deleted' }
          return { ok: false, reason: 'missing_parent' }
        }
        data.routineDayId = day.id
      } else if (typeof row.data.routineSlug === 'string' && row.data.routineSlug !== '') {
        const routines = (await tbl(tx, 'routines')
          .where('slug')
          .equals(row.data.routineSlug)
          .toArray()) as Row[]
        const routine = routines.find((candidate) => candidate.isCustom !== true)
        if (!routine) return { ok: false, reason: 'missing_parent' }
        const dayIndex = row.data.dayIndex
        if (typeof dayIndex !== 'number') return { ok: false, reason: 'invalid_data' }
        const days = (await tbl(tx, 'routineDays')
          .where('routineId')
          .equals(routine.id as number)
          .toArray()) as Row[]
        const day = days.find((candidate) => candidate.dayIndex === dayIndex)
        if (!day) return { ok: false, reason: 'missing_parent' }
        data.routineDayId = day.id
      } else {
        return { ok: false, reason: 'missing_parent' }
      }
      delete data.routineSlug
      delete data.dayIndex
      let unknownExercise = false
      const exerciseSlug = row.data.exerciseSlug
      if (typeof exerciseSlug === 'string' && exerciseSlug !== '') {
        const exercise = (await tbl(tx, 'exercises').where('slug').equals(exerciseSlug).first()) as Row | undefined
        if (exercise && typeof exercise.id === 'number') {
          data.exerciseId = exercise.id
        } else if (typeof data.exerciseId === 'number') {
          unknownExercise = true
        } else {
          return { ok: false, reason: 'invalid_data' }
        }
      } else if (typeof data.exerciseId !== 'number') {
        return { ok: false, reason: 'invalid_data' }
      }
      return { ok: true, prepared: { data, unknownExercise } }
    }
    case 'workouts': {
      const routineUid = row.data.routineUid
      const routineDayUid = row.data.routineDayUid
      const routineSlug = row.data.routineSlug
      let unknownRoutine = false
      if (typeof routineUid === 'string' && routineUid !== '') {
        const routine = (await tbl(tx, 'routines').where('uid').equals(routineUid).first()) as Row | undefined
        if (!routine) {
          const tomb = await tbl(tx, 'syncTombstones').get(['routines', routineUid])
          if (tomb) {
            data.routineId = null
            data.routineDayId = null
            delete data.routineSlug
            delete data.dayIndex
          } else {
            return { ok: false, reason: 'missing_parent' }
          }
        } else {
          data.routineId = routine.id
          if (typeof routineDayUid === 'string' && routineDayUid !== '') {
            const day = (await tbl(tx, 'routineDays').where('uid').equals(routineDayUid).first()) as Row | undefined
            if (!day) {
              const dayTomb = await tbl(tx, 'syncTombstones').get(['routineDays', routineDayUid])
              if (dayTomb) data.routineDayId = null
              else return { ok: false, reason: 'missing_parent' }
            } else {
              data.routineDayId = day.id
            }
          } else {
            data.routineDayId = null
          }
          delete data.routineSlug
          delete data.dayIndex
        }
      } else if (typeof routineSlug === 'string' && routineSlug !== '') {
        const routines = (await tbl(tx, 'routines').where('slug').equals(routineSlug).toArray()) as Row[]
        const routine = routines.find((candidate) => candidate.isCustom !== true)
        if (!routine) {
          data.routineId = null
          data.routineDayId = null
          unknownRoutine = true
        } else {
          data.routineId = routine.id
          const dayIndex = row.data.dayIndex
          if (typeof dayIndex === 'number') {
            const days = (await tbl(tx, 'routineDays')
              .where('routineId')
              .equals(routine.id as number)
              .toArray()) as Row[]
            const day = days.find((candidate) => candidate.dayIndex === dayIndex)
            data.routineDayId = day?.id ?? null
            if (!day) unknownRoutine = true
          } else {
            data.routineDayId = null
          }
          data.routineSlug = routineSlug
          if (typeof row.data.dayIndex === 'number') data.dayIndex = row.data.dayIndex
        }
      } else {
        data.routineId = null
        data.routineDayId = null
      }
      const slugs = row.data.snapshotExerciseSlugs
      if (isRecord(slugs)) {
        const localIdBySlug: Record<string, number> = {}
        for (const slug of new Set(Object.values(slugs))) {
          if (typeof slug !== 'string' || slug === '') continue
          const exercise = (await tbl(tx, 'exercises').where('slug').equals(slug).first()) as Row | undefined
          if (exercise && typeof exercise.id === 'number') localIdBySlug[slug] = exercise.id
        }
        const slugMap: Record<string, string> = {}
        for (const [key, slug] of Object.entries(slugs)) {
          if (typeof slug === 'string' && slug !== '') slugMap[key] = slug
        }
        let missing = false
        for (const snapshotKey of ['muscleSnapshot', 'planSnapshot'] as const) {
          if (!isRecord(data[snapshotKey])) continue
          const remapped = remapSnapshotExerciseIds(
            data[snapshotKey] as Record<string, unknown>,
            slugMap,
            localIdBySlug,
          )
          if (remapped.missingSlugs.length > 0) missing = true
          data[snapshotKey] = remapped.snapshot
        }
        if (missing) unknownRoutine = true
      }
      return { ok: true, prepared: { data, unknownRoutine } }
    }
    case 'workoutSets': {
      const workoutUid = row.data.workoutUid
      if (typeof workoutUid !== 'string' || workoutUid === '') return { ok: false, reason: 'invalid_data' }
      const workout = (await tbl(tx, 'workouts').where('uid').equals(workoutUid).first()) as Row | undefined
      if (!workout) {
        const tomb = await tbl(tx, 'syncTombstones').get(['workouts', workoutUid])
        if (tomb) return { ok: false, reason: 'parent_deleted' }
        return { ok: false, reason: 'missing_parent' }
      }
      data.workoutId = workout.id
      let unknownExercise = false
      const exerciseSlug = row.data.exerciseSlug
      if (typeof exerciseSlug === 'string' && exerciseSlug !== '') {
        const exercise = (await tbl(tx, 'exercises').where('slug').equals(exerciseSlug).first()) as Row | undefined
        if (exercise && typeof exercise.id === 'number') data.exerciseId = exercise.id
        else if (typeof data.exerciseId === 'number') unknownExercise = true
        else return { ok: false, reason: 'invalid_data' }
      } else if (typeof data.exerciseId !== 'number') {
        return { ok: false, reason: 'invalid_data' }
      }
      return { ok: true, prepared: { data, unknownExercise } }
    }
    case 'sessionJournals': {
      const workoutUid = row.data.workoutUid
      if (typeof workoutUid !== 'string' || workoutUid === '') return { ok: false, reason: 'invalid_data' }
      const workout = (await tbl(tx, 'workouts').where('uid').equals(workoutUid).first()) as Row | undefined
      if (!workout) {
        const tomb = await tbl(tx, 'syncTombstones').get(['workouts', workoutUid])
        if (tomb) return { ok: false, reason: 'parent_deleted' }
        return { ok: false, reason: 'missing_parent' }
      }
      data.workoutId = workout.id
      break
    }
    case 'mealEntries': {
      const items = data.items
      if (!Array.isArray(items)) return { ok: false, reason: 'invalid_data' }
      const foods = await getFoodsCache(h)
      const nextItems: Row[] = []
      for (const rawItem of items) {
        if (!isRecord(rawItem)) return { ok: false, reason: 'invalid_data' }
        const item: Row = { ...rawItem }
        const foodKey = item.foodKey
        if (typeof foodKey !== 'string' || foodKey === '') return { ok: false, reason: 'invalid_data' }
        const seedId = FOOD_SEED_IDS.get(foodKey)
        if (seedId !== undefined) {
          item.foodId = seedId
        } else {
          const localFood = foods.get(foodKey)
          if (!localFood || typeof localFood.id !== 'number') {
            return { ok: false, reason: 'missing_parent' }
          }
          item.foodId = localFood.id
        }
        nextItems.push(item)
      }
      data.items = nextItems
      break
    }
    case 'foods': {
      if (typeof data.foodKey !== 'string' || data.foodKey === '') return { ok: false, reason: 'invalid_data' }
      break
    }
    case 'exerciseNotes': {
      let exerciseId = data.exerciseId
      let unknownExercise = false
      const exerciseSlug = row.data.exerciseSlug
      if (typeof exerciseSlug === 'string' && exerciseSlug !== '') {
        const exercise = (await tbl(tx, 'exercises').where('slug').equals(exerciseSlug).first()) as Row | undefined
        if (exercise && typeof exercise.id === 'number') {
          exerciseId = exercise.id
        } else if (typeof exerciseId === 'number') {
          unknownExercise = true
        } else {
          return { ok: false, reason: 'invalid_data' }
        }
      } else if (typeof exerciseId !== 'number') {
        return { ok: false, reason: 'invalid_data' }
      }
      data.exerciseId = exerciseId
      return {
        ok: true,
        prepared: { data, unknownExercise, noteExerciseId: exerciseId as number },
      }
    }
    case 'achievementClaims': {
      if (typeof data.claimKey === 'string' && data.claimKey !== row.recordKey) {
        return { ok: false, reason: 'invalid_data' }
      }
      data.claimKey = row.recordKey
      break
    }
    default:
      break
  }

  if (typeof data.updatedAt !== 'string' || data.updatedAt === '') {
    data.updatedAt = row.clientUpdatedAt
  }
  return { ok: true, prepared: { data } }
}

type RowProcessOutcome =
  | { kind: 'applied'; remap?: { reason: string } }
  | { kind: 'kept' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'ignored'; reason: string }

const processRow = async (
  h: ApplyHelpers,
  row: NormalizedSyncPullRow,
): Promise<RowProcessOutcome> => {
  const { tx } = h
  const tableName = row.tableName
  const recordKey = row.recordKey
  if (!identityKindOf(tableName)) return { kind: 'blocked', reason: 'unknown_table' }

  const outbox = await getOutboxEntry(h, tableName, recordKey)
  const liveLocal =
    outbox && isLiveOutboxStatus(outbox.status)
      ? {
          deleted: outbox.op === 'delete',
          timestamp:
            outbox.op === 'delete'
              ? (outbox.deletedAt ?? outbox.clientUpdatedAt)
              : outbox.clientUpdatedAt,
        }
      : null
  const remoteState = {
    deleted: row.deleted,
    timestamp: row.deleted ? (row.deletedAt ?? row.clientUpdatedAt) : row.clientUpdatedAt,
  }
  if (decideSyncPullConflict(liveLocal, remoteState) === 'keep_local') {
    return { kind: 'kept' }
  }

  if (row.deleted) {
    const existing = await findLocalByRecordKey(tx, tableName, recordKey)
    await deleteRecordWithCascade(h, tableName, recordKey, existing, row.data, {
      deletedAt: row.deletedAt ?? row.clientUpdatedAt,
    })
    return { kind: 'applied' }
  }

  let existing = await findLocalByRecordKey(tx, tableName, recordKey)
  const preparedResult = await prepareUpsert(h, row)
  if (!preparedResult.ok) {
    if (preparedResult.reason === 'parent_deleted') {
      return { kind: 'ignored', reason: 'parent_deleted' }
    }
    return { kind: 'blocked', reason: preparedResult.reason }
  }
  const prepared = preparedResult.prepared
  const data = prepared.data
  const kind = identityKindOf(tableName)
  if (tableName === 'exerciseNotes' && typeof prepared.noteExerciseId === 'number') {
    const byLocalKey = (await tbl(tx, 'exerciseNotes').get(prepared.noteExerciseId)) as Row | undefined
    if (byLocalKey) existing = existing ?? byLocalKey
  }

  if (tableName === 'profile') {
    const existingProfile =
      existing ?? ((await tbl(tx, 'profile').toArray())[0] as Row | undefined)
    const existingUid =
      typeof existingProfile?.uid === 'string' && existingProfile.uid !== ''
        ? existingProfile.uid
        : await chooseUid(h, 'profile', kind, recordKey, undefined, undefined)
    const userId =
      typeof existingProfile?.userId === 'string' && existingProfile.userId !== ''
        ? existingProfile.userId
        : newUid()
    await tbl(tx, 'profile').put({ ...data, id: 1, uid: existingUid, userId })
    await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
    await supersedeOutbox(h, tableName, recordKey)
    return { kind: 'applied' }
  }

  if (tableName === 'activeProgram') {
    const programRows = (await tbl(tx, 'activeProgram').toArray()) as Row[]
    for (const existingRow of programRows) {
      if (existingRow.id !== 1) await tbl(tx, 'activeProgram').delete(existingRow.id)
    }
    await tbl(tx, 'activeProgram').put({ ...data, id: 1 })
    await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
    await supersedeOutbox(h, tableName, recordKey)
    return { kind: 'applied' }
  }

  if (tableName === 'meta') {
    await tbl(tx, 'meta').put({ ...data, key: recordKey })
    await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
    await supersedeOutbox(h, tableName, recordKey)
    return { kind: 'applied' }
  }

  if (tableName === 'exerciseNotes') {
    const exerciseId = data.exerciseId as number
    await tbl(tx, 'exerciseNotes').put({ ...data, exerciseId })
    await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
    if (recordKey !== `ex:${exerciseId}`) {
      await tbl(tx, 'syncTombstones').delete([tableName, `ex:${exerciseId}`])
    }
    await supersedeOutbox(h, tableName, recordKey)
    return {
      kind: 'applied',
      ...(prepared.unknownExercise ? { remap: { reason: 'unknown_exercise' } } : {}),
    }
  }

  const existingRow = existing
  const id =
    typeof existingRow?.id === 'number' ? existingRow.id : await nextId(h, tableName)
  const next: Row = { ...data, id }

  if (tableName === 'achievementClaims') next.claimKey = recordKey
  if (tableName === 'periodizationPlans') {
    const existingActive = existingRow?.isActive === true
    delete next.isActive
    next.isActive = existingActive
  }

  if (TABLES_WITH_UID_INDEX.has(tableName)) {
    const uid = await chooseUid(h, tableName, kind, recordKey, existingRow, data.uid)
    next.uid = uid
  } else {
    delete next.uid
  }

  const oldExerciseId =
    tableName === 'workoutSets' && typeof existingRow?.exerciseId === 'number'
      ? existingRow.exerciseId
      : undefined
  await tbl(tx, tableName).put(next)
  if (tableName === 'workoutSets') {
    if (oldExerciseId !== undefined) h.affectedExercises.add(oldExerciseId)
    if (typeof next.exerciseId === 'number') h.affectedExercises.add(next.exerciseId)
  }
  if (tableName === 'foods') {
    if (h.foodsCache && typeof next.foodKey === 'string') h.foodsCache.set(next.foodKey, next)
    else h.foodsCache = null
  }
  await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
  await supersedeOutbox(h, tableName, recordKey)
  const remapReason = prepared.unknownExercise
    ? 'unknown_exercise'
    : prepared.unknownRoutine
      ? 'unknown_catalog_routine'
      : undefined
  return {
    kind: 'applied',
    ...(remapReason ? { remap: { reason: remapReason } } : {}),
  }
}

interface ApplyPageResult {
  applied: number
  kept: number
  blocked: number
  pendingRetries: number
  traversal: Record<string, number>
}

const applyPage = async (
  db: GymLabDB,
  rawRows: SyncPullRow[],
  deps: PullEngineDeps,
  nowIso: string,
): Promise<ApplyPageResult> => {
  let output: ApplyPageResult = {
    applied: 0,
    kept: 0,
    blocked: 0,
    pendingRetries: 0,
    traversal: {},
  }
  beginRemoteApplyActivity()
  try {
    await db.transaction('rw', TRANSACTION_TABLES, async (tx) => {
      markRemoteApplyTransaction(tx)
      const helpers: ApplyHelpers = {
        tx,
        nowIso,
        idCaches: new Map(),
        foodsCache: null,
        affectedExercises: new Set(),
        onBlocked: deps.onBlocked,
      }
      const stateRows = (await tbl(tx, 'syncState').toArray()) as SyncStateRow[]
      const stateRow = stateRows.find((candidate) => candidate.key === 'state')
      const traversal: Record<string, number> = { ...(stateRow?.pullTraversal ?? {}) }
      const retries = new Map<string, SyncPullRetryState>()
      const initialRetryKeys = new Set<string>()
      for (const candidate of stateRows) {
        if (candidate.key.startsWith(RETRY_PREFIX) && candidate.pullRetry) {
          retries.set(candidate.key, candidate.pullRetry)
          initialRetryKeys.add(candidate.key)
        }
      }
      const touchedRetryKeys = new Set<string>()
      let applied = 0
      let kept = 0

      const normalizedRows: NormalizedSyncPullRow[] = []
      for (const raw of rawRows) {
        const revision = rawRevision(raw)
        const rawTable =
          isRecord(raw) && typeof raw.table_name === 'string' && raw.table_name !== ''
            ? raw.table_name
            : null
        if (rawTable && revision !== null) {
          traversal[rawTable] = Math.max(traversal[rawTable] ?? 0, revision)
        }
        const normalized = normalizeSyncPullRow(raw)
        if (!normalized.ok) {
          const retry = retryFromRaw(raw, normalized.reason, nowIso)
          const key = retryKeyOf(retry.tableName, retry.recordKey)
          retries.set(key, retry)
          touchedRetryKeys.add(key)
          deps.onBlocked?.({ tableName: retry.tableName, recordKey: retry.recordKey, reason: retry.reason })
          continue
        }
        normalizedRows.push(normalized.row)
      }

      for (const row of sortSyncPullRowsForApply(normalizedRows)) {
        const retryKey = retryKeyOf(row.tableName, row.recordKey)
        touchedRetryKeys.add(retryKey)
        const outcome = await processRow(helpers, row)
        if (outcome.kind === 'applied') {
          applied += 1
          retries.delete(retryKey)
          if (outcome.remap) {
            const existingRetry = retries.get(retryKey)
            retries.set(
              retryKey,
              retryFromNormalized(
                row,
                'remap',
                outcome.remap.reason,
                existingRetry?.firstSeenAt ?? nowIso,
                nowIso,
              ),
            )
          }
        } else if (outcome.kind === 'kept' || outcome.kind === 'ignored') {
          kept += 1
          retries.delete(retryKey)
        } else {
          const existingRetry = retries.get(retryKey)
          retries.set(
            retryKey,
            retryFromNormalized(
              row,
              'blocked',
              outcome.reason,
              existingRetry?.firstSeenAt ?? nowIso,
              nowIso,
            ),
          )
          deps.onBlocked?.({ tableName: row.tableName, recordKey: row.recordKey, reason: outcome.reason })
        }
      }

      // Reintenta filas pendientes de ciclos/paginas anteriores (p. ej. un hijo cuyo
      // padre llegó en esta página o una app actualizada con el catálogo).
      const retryEntries = [...retries.entries()]
        .filter(([key]) => !touchedRetryKeys.has(key))
        .map(([key, retry]) => ({ key, retry }))
        .sort((a, b) => {
          const order = tableOrder(a.retry.tableName) - tableOrder(b.retry.tableName)
          if (order !== 0) return order
          return a.retry.revision - b.retry.revision
        })
      for (const { key, retry } of retryEntries) {
        if (!retries.has(key)) continue
        const normalized = normalizedFromRetry(retry)
        if (!normalized) continue
        const outcome = await processRow(helpers, normalized)
        if (outcome.kind === 'applied') {
          applied += 1
          retries.delete(key)
          if (outcome.remap) {
            retries.set(
              key,
              retryFromNormalized(normalized, 'remap', outcome.remap.reason, retry.firstSeenAt, nowIso),
            )
          }
        } else if (outcome.kind === 'kept' || outcome.kind === 'ignored') {
          kept += 1
          retries.delete(key)
        } else {
          const next = retryFromNormalized(
            normalized,
            retry.kind === 'remap' ? 'remap' : 'blocked',
            outcome.reason,
            retry.firstSeenAt,
            nowIso,
          )
          retries.set(key, next)
        }
      }

      // Cursores por tabla: una tabla con filas bloqueadas no avanza su cursor
      // aplicado; traversal sí avanza para no repetir la misma página sin fin.
      const blockingTables = new Set(
        [...retries.values()]
          .filter((retry) => retry.kind === 'blocked')
          .map((retry) => retry.tableName),
      )
      const cursorRows = (await tbl(tx, 'syncCursors').toArray()) as Array<{
        tableName: string
        revision: number
      }>
      const cursorByTable = new Map(cursorRows.map((row) => [row.tableName, row.revision]))
      const tables = new Set<string>([
        ...cursorByTable.keys(),
        ...Object.keys(traversal),
        ...blockingTables,
      ])
      for (const tableName of tables) {
        const previous = cursorByTable.get(tableName) ?? 0
        if (blockingTables.has(tableName)) {
          if (!cursorByTable.has(tableName)) {
            await tbl(tx, 'syncCursors').put({ tableName, revision: 0 })
          }
          continue
        }
        const nextRevision = Math.max(previous, traversal[tableName] ?? 0)
        if (nextRevision !== previous || !cursorByTable.has(tableName)) {
          await tbl(tx, 'syncCursors').put({ tableName, revision: nextRevision })
        }
      }

      for (const key of initialRetryKeys) {
        if (!retries.has(key)) await tbl(tx, 'syncState').delete(key)
      }
      for (const [key, retry] of retries) {
        const previous = stateRows.find((candidate) => candidate.key === key)?.pullRetry
        if (!previous || JSON.stringify(previous) !== JSON.stringify(retry)) {
          await tbl(tx, 'syncState').put({ key, pullRetry: retry } as SyncStateRow)
        }
      }
      const nextState: SyncStateRow = {
        ...(stateRow ?? { key: 'state' }),
        key: 'state',
        pullTraversal: traversal,
      }
      await tbl(tx, 'syncState').put(nextState)

      if (helpers.affectedExercises.size > 0) {
        const sets = (await tbl(tx, 'workoutSets').toArray()) as unknown as WorkoutSet[]
        const { prs } = rebuildPrsAndVolumes(sets)
        const affected = helpers.affectedExercises
        const prsTable = tbl(tx, 'prs')
        for (const exerciseId of affected) {
          const existing = (await prsTable
            .where('exerciseId')
            .equals(exerciseId)
            .toArray()) as Row[]
          const desired = prs.filter(
            (pr) => pr.exerciseId === exerciseId,
          ) as unknown as Row[]
          const desiredByKey = new Map<string, Row>(
            desired.map((pr) => [String(pr.reps), pr]),
          )
          for (const current of existing) {
            const key = String(current.reps)
            const target = desiredByKey.get(key)
            if (!target) {
              await prsTable.delete(current.id)
              continue
            }
            desiredByKey.delete(key)
            const unchanged =
              current.weightKg === target.weightKg &&
              current.date === target.date &&
              current.reps === target.reps &&
              current.exerciseId === target.exerciseId
            if (!unchanged) {
              await prsTable.put({ ...current, ...target, id: current.id })
            }
          }
          for (const target of desiredByKey.values()) {
            await prsTable.add(target as never)
          }
        }
      }

      output = {
        applied,
        kept,
        blocked: retries.size,
        pendingRetries: retries.size,
        traversal,
      }
      // La época sube antes del commit para que cualquier observador que reaccione
      // a la transacción ya vea que el cambio vino de remoto.
      bumpRemoteApplyEpoch()
    })
  } finally {
    endRemoteApplyActivity()
  }
  return output
}

const buildPullCursors = async (
  db: GymLabDB,
  traversal: Record<string, number>,
): Promise<Record<string, number>> => {
  const cursors: Record<string, number> = {}
  const rows = (await db.table('syncCursors').toArray()) as Array<{
    tableName: string
    revision: number
  }>
  for (const row of rows) {
    if (typeof row.tableName === 'string' && typeof row.revision === 'number') {
      cursors[row.tableName] = row.revision
    }
  }
  for (const [table, revision] of Object.entries(traversal)) {
    if (!Number.isFinite(revision)) continue
    cursors[table] = Math.max(cursors[table] ?? 0, revision)
  }
  return cursors
}

const consumePullResets = async (db: GymLabDB): Promise<Record<string, number>> =>
  db.transaction('rw', ['syncState', 'syncCursors'], async (tx) => {
    const stateRows = (await tx.table('syncState').toArray()) as SyncStateRow[]
    const stateRow = stateRows.find((row) => row.key === 'state')
    const traversal: Record<string, number> = { ...(stateRow?.pullTraversal ?? {}) }
    const resetTables = stateRow?.pullResetTables ?? []
    if (resetTables.length === 0) return traversal
    const resetSet = new Set(resetTables)
    for (const table of resetSet) {
      await db.table('syncCursors').delete(table)
      delete traversal[table]
    }
    for (const row of stateRows) {
      if (
        row.key.startsWith(RETRY_PREFIX) &&
        row.pullRetry &&
        resetSet.has(row.pullRetry.tableName)
      ) {
        await db.table('syncState').delete(row.key)
      }
    }
    const nextState: SyncStateRow = {
      ...(stateRow ?? { key: 'state' }),
      key: 'state',
      pullTraversal: traversal,
    }
    delete nextState.pullResetTables
    await db.table('syncState').put(nextState)
    return traversal
  })

const runPull = async (deps: PullEngineDeps): Promise<SyncPullCycleResult> => {
  const start = await startSyncCycle(deps)
  if (!start.ok) {
    return {
      status: start.status,
      ...(start.reason ? { reason: start.reason } : {}),
      applied: 0,
      kept: 0,
      blocked: 0,
      pages: 0,
      pendingRetries: 0,
    }
  }
  const ctx = start.ctx
  const { db } = ctx
  const transport = deps.transport ?? DEFAULT_TRANSPORT
  const pageSize = Math.min(Math.max(Math.floor(deps.pageSize ?? DEFAULT_PAGE_SIZE), 1), 1000)
  const maxPages = Math.max(1, Math.floor(deps.maxPages ?? DEFAULT_MAX_PAGES))
  let applied = 0
  let kept = 0
  let blocked = 0
  let pages = 0
  let pendingRetries = 0
  let didCommunicate = false
  let outcome:
    | { status: 'done' }
    | {
        status: 'deferred' | 'retry' | 'offline' | 'needs_reauth'
        reason?: string
        errorCode?: string
      } = { status: 'done' }

  try {
    let traversal = await consumePullResets(db)
    while (pages < maxPages) {
      let beforeGuard
      try {
        beforeGuard = await ctx.guard()
      } catch {
        outcome = { status: 'retry', errorCode: 'state_unavailable' }
        break
      }
      if (beforeGuard) {
        outcome = { status: 'deferred', reason: beforeGuard.reason }
        break
      }
      let cursors: Record<string, number>
      try {
        cursors = await buildPullCursors(db, traversal)
      } catch {
        outcome = { status: 'retry', errorCode: 'state_unavailable' }
        break
      }
      let rows: SyncPullRow[]
      try {
        rows = await transport.pull(cursors, { userId: ctx.accountId, limit: pageSize })
        didCommunicate = true
        if (!Array.isArray(rows)) throw { status: 500, message: 'invalid_response' }
      } catch (rawError) {
        const error = normalizeSyncTransportError(rawError)
        if (error.kind === 'unauthorized') {
          outcome = { status: 'needs_reauth', errorCode: error.code ?? 'unauthorized' }
        } else if (error.kind === 'offline') {
          outcome = { status: 'offline', errorCode: error.code ?? 'offline' }
        } else if (error.kind === 'network') {
          outcome = { status: 'offline', errorCode: error.code ?? 'network' }
        } else {
          outcome = { status: 'retry', errorCode: error.code ?? error.kind }
        }
        break
      }
      if (deps.beforePageApply) {
        try {
          await deps.beforePageApply(rows, pages)
        } catch {
          outcome = { status: 'retry', errorCode: 'interrupted' }
          break
        }
      }
      let afterFetchGuard
      try {
        afterFetchGuard = await ctx.guard()
      } catch {
        outcome = { status: 'retry', errorCode: 'state_unavailable' }
        break
      }
      if (afterFetchGuard) {
        outcome = { status: 'deferred', reason: afterFetchGuard.reason }
        break
      }
      let page: ApplyPageResult
      try {
        page = await applyPage(db, rows, deps, new Date(ctx.tick()).toISOString())
      } catch {
        outcome = { status: 'retry', errorCode: 'apply_failed' }
        break
      }
      pages += 1
      applied += page.applied
      kept += page.kept
      blocked = page.blocked
      pendingRetries = page.pendingRetries
      traversal = page.traversal
      if (rows.length === 0) break
      const progressed = rows.some((raw) => {
        if (!isRecord(raw)) return false
        const table = typeof raw.table_name === 'string' ? raw.table_name : ''
        const revision = rawRevision(raw)
        if (!table || revision === null) return false
        return revision > (cursors[table] ?? 0)
      })
      if (!progressed) break
      if (rows.length < pageSize) break
    }
  } finally {
    await ctx.release()
  }

  if (outcome.status === 'done') {
    await ctx.saveState({
      status: 'idle',
      clearError: true,
      ...(didCommunicate ? { lastSyncAt: new Date(ctx.tick()).toISOString() } : {}),
    })
  } else if (
    outcome.status === 'offline' ||
    outcome.status === 'retry' ||
    outcome.status === 'needs_reauth'
  ) {
    await ctx.saveState({
      status: outcome.status,
      lastError: outcome.errorCode ?? outcome.status,
    })
  }

  const deferredReason =
    outcome.status === 'deferred' && outcome.reason
      ? { reason: outcome.reason as SyncPullCycleResult['reason'] }
      : {}
  const errorCode =
    outcome.status !== 'done' && outcome.status !== 'deferred' && outcome.errorCode
      ? { errorCode: outcome.errorCode }
      : {}
  return {
    status: outcome.status,
    ...deferredReason,
    ...errorCode,
    applied,
    kept,
    blocked,
    pages,
    pendingRetries,
  }
}

export const createPullEngine = (deps: PullEngineDeps): PullEngine => ({
  pull: () => runPull(deps),
})

export const pullRemote = (deps: PullEngineDeps): Promise<SyncPullCycleResult> => runPull(deps)
