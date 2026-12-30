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
  buildUpsertOutboxRow,
  isLiveOutboxStatus,
  type SyncOutboxRow,
  type SyncPullRetryState,
  type SyncStateRow,
  type SyncTombstoneRow,
} from '@/domain/sync'
import {
  compareSyncTimestamps,
  decideSyncPullConflict,
  normalizeSyncPullRow,
  remapSnapshotExerciseIds,
  sortSyncPullRowsForApply,
  type NormalizedSyncPullRow,
  type SyncPullCycleResult,
  type SyncPullRow,
  type SyncPullTransport,
} from '@/domain/syncPull'
import {
  validatePullRowIdentity,
  validateSyncPullData,
} from '@/domain/syncPullValidation'
import { originKeyOf } from '@/domain/syncOrigin'
import { decideParentChild } from '@/domain/syncParentChild'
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
const PENDING_PREFIX = 'pendingChild:'
const PARENT_TABLES = new Set(['workouts', 'routines', 'routineDays'])
const ORIGIN_TRACKED_TABLES = new Set([
  'workouts',
  'workoutSets',
  'dailySteps',
  'mealEntries',
  'bodyWeight',
])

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

const maxIsoTimestamp = (a: string | undefined | null, b: string | undefined | null): string | undefined => {
  if (!a) return b ?? undefined
  if (!b) return a
  return compareSyncTimestamps(a, b) >= 0 ? a : b
}

const isNewerIso = (
  newerValue: string | undefined | null,
  olderValue: string | undefined | null,
): boolean =>
  typeof newerValue === 'string' &&
  typeof olderValue === 'string' &&
  compareSyncTimestamps(newerValue, olderValue) > 0

const rowUpdatedAtOf = (row: Row | undefined): string | undefined =>
  row && typeof row.updatedAt === 'string' ? row.updatedAt : undefined

const markRemoteOrigin = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  updatedAt: string,
): Promise<void> => {
  if (!ORIGIN_TRACKED_TABLES.has(tableName)) return
  await tbl(h.tx, 'syncState').put({
    key: originKeyOf(tableName, recordKey),
    remoteUpdatedAt: updatedAt,
  } as SyncStateRow)
}

const syncOriginMarkerIfPresent = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  updatedAt: string,
): Promise<void> => {
  if (!ORIGIN_TRACKED_TABLES.has(tableName)) return
  const key = originKeyOf(tableName, recordKey)
  const existing = (await tbl(h.tx, 'syncState').get(key)) as SyncStateRow | undefined
  if (existing && typeof existing.remoteUpdatedAt === 'string') {
    await tbl(h.tx, 'syncState').put({ ...existing, key, remoteUpdatedAt: updatedAt } as SyncStateRow)
  }
}

const enqueueRevivalUpsert = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  uid: string | undefined,
  timestamp: string,
): Promise<void> => {
  const existing = await getOutboxEntry(h, tableName, recordKey)
  const entry = buildUpsertOutboxRow(existing, {
    tableName,
    recordKey,
    uid,
    clientUpdatedAt: timestamp,
    createdAt: h.nowIso,
  })
  await tbl(h.tx, 'syncOutbox').put(entry)
}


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

interface StoreTombstoneOptions {
  cascade?: boolean
  content?: Row
  localId?: number
  parentTable?: string
  parentRecordKey?: string
}

const storeTombstone = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  uid: string | undefined,
  data: Row,
  deletedAt: string,
  options: StoreTombstoneOptions = {},
): Promise<void> => {
  const table = tbl(h.tx, 'syncTombstones')
  const existing = (await table.get([tableName, recordKey])) as SyncTombstoneRow | undefined
  const cascade = options.cascade === true || data.deletedByParent === true
  const identityData = buildSyncTombstoneData(tableName, recordKey, data)
  if (cascade) identityData.deletedByParent = true
  const previousPushedAt =
    existing && typeof existing.pushedAt === 'string' && existing.deletedAt === deletedAt
      ? existing.pushedAt
      : undefined
  const content =
    options.content ??
    (cascade && existing?.cascadeDeleted && existing.content ? existing.content : undefined)
  const localId = options.localId ?? (cascade && existing?.cascadeDeleted ? existing.localId : undefined)
  const parentTable =
    options.parentTable ?? (cascade && existing?.cascadeDeleted ? existing.parentTable : undefined)
  const parentRecordKey =
    options.parentRecordKey ??
    (cascade && existing?.cascadeDeleted ? existing.parentRecordKey : undefined)
  const detachedWorkouts = existing?.detachedWorkouts
  const stone: SyncTombstoneRow = {
    tableName,
    recordKey,
    ...(uid ? { uid } : {}),
    deletedAt,
    ...(Object.keys(identityData).length > 0 ? { data: identityData } : {}),
    pushedAt: previousPushedAt ?? h.nowIso,
    ...(cascade ? { cascadeDeleted: true } : {}),
    ...(content ? { content: cloneData(content) } : {}),
    ...(typeof localId === 'number' ? { localId } : {}),
    ...(parentTable ? { parentTable } : {}),
    ...(parentRecordKey ? { parentRecordKey } : {}),
    ...(detachedWorkouts && detachedWorkouts.length > 0 ? { detachedWorkouts } : {}),
  }
  await table.put(stone)
}

interface DeleteContext {
  deletedAt: string
  cascade?: boolean
  parentTable?: string
  parentRecordKey?: string
  rememberContent?: boolean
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
  const cascade = ctx.cascade === true || remoteData?.deletedByParent === true
  const uid =
    typeof existing?.uid === 'string' && existing.uid !== ''
      ? existing.uid
      : kind === 'uid'
        ? recordKey
        : typeof remoteData?.uid === 'string'
          ? remoteData.uid
          : undefined
  const localId = typeof existing?.id === 'number' ? existing.id : undefined
  if (existing) await deleteLocalRow(h.tx, tableName, existing, recordKey)
  await storeTombstone(h, tableName, recordKey, uid, source, ctx.deletedAt, {
    cascade,
    ...(ctx.rememberContent !== false && existing ? { content: existing } : {}),
    ...(typeof localId === 'number' ? { localId } : {}),
    ...(ctx.parentTable ? { parentTable: ctx.parentTable } : {}),
    ...(ctx.parentRecordKey ? { parentRecordKey: ctx.parentRecordKey } : {}),
  })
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
      if (key) {
        await deleteRecordWithCascade(h, 'routineDays', key, day, day, {
          deletedAt: ctx.deletedAt,
          cascade: true,
          parentTable: 'routines',
          parentRecordKey: recordKey,
          rememberContent: true,
        })
      }
    }
    const dayKeyById = new Map<unknown, string>()
    for (const day of days) {
      const key = recordIdentity('routineDays', day)
      if (key) dayKeyById.set(day.id, key)
    }
    const workouts = (await tbl(h.tx, 'workouts').toArray()) as Row[]
    const detached: Array<{ recordKey: string; dayKey?: string }> = []
    for (const workout of workouts) {
      const matchesRoutine = workout.routineId === routineId
      const matchesDay = dayIds.has(workout.routineDayId)
      if (!matchesRoutine && !matchesDay) continue
      const workoutKey = recordIdentity('workouts', workout)
      const dayKey = dayKeyById.get(workout.routineDayId)
      if (workoutKey) detached.push({ recordKey: workoutKey, ...(dayKey ? { dayKey } : {}) })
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
    if (detached.length > 0) {
      const currentStone = (await tbl(h.tx, 'syncTombstones').get([
        'routines',
        recordKey,
      ])) as SyncTombstoneRow | undefined
      if (currentStone) {
        await tbl(h.tx, 'syncTombstones').put({
          ...currentStone,
          detachedWorkouts: [...(currentStone.detachedWorkouts ?? []), ...detached],
        })
      }
    }
    const program = (await tbl(h.tx, 'activeProgram').toArray()) as Row[]
    for (const row of program) {
      if (row.routineId !== routineId) continue
      await deleteRecordWithCascade(h, 'activeProgram', '1', row, row, {
        deletedAt: ctx.deletedAt,
        cascade: true,
        parentTable: 'routines',
        parentRecordKey: recordKey,
        rememberContent: true,
      })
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
      if (key) {
        await deleteRecordWithCascade(h, 'routineItems', key, item, item, {
          deletedAt: ctx.deletedAt,
          cascade: true,
          parentTable: 'routineDays',
          parentRecordKey: recordKey,
          rememberContent: true,
        })
      }
    }
    const workouts = (await tbl(h.tx, 'workouts').toArray()) as Row[]
    const detached: Array<{ recordKey: string }> = []
    for (const workout of workouts) {
      if (workout.routineDayId !== dayId) continue
      const workoutKey = recordIdentity('workouts', workout)
      if (workoutKey) detached.push({ recordKey: workoutKey })
      const next: Row = { ...workout, routineDayId: null }
      delete next.dayIndex
      await tbl(h.tx, 'workouts').put(next)
    }
    if (detached.length > 0) {
      const currentStone = (await tbl(h.tx, 'syncTombstones').get([
        'routineDays',
        recordKey,
      ])) as SyncTombstoneRow | undefined
      if (currentStone) {
        await tbl(h.tx, 'syncTombstones').put({
          ...currentStone,
          detachedWorkouts: [...(currentStone.detachedWorkouts ?? []), ...detached],
        })
      }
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
      if (key) {
        await deleteRecordWithCascade(h, 'workoutSets', key, set, set, {
          deletedAt: ctx.deletedAt,
          cascade: true,
          parentTable: 'workouts',
          parentRecordKey: recordKey,
          rememberContent: true,
        })
      }
    }
    const journals = (await tbl(h.tx, 'sessionJournals')
      .where('workoutId')
      .equals(workoutId)
      .toArray()) as Row[]
    for (const journal of journals) {
      const key = recordIdentity('sessionJournals', journal)
      if (key) {
        await deleteRecordWithCascade(h, 'sessionJournals', key, journal, journal, {
          deletedAt: ctx.deletedAt,
          cascade: true,
          parentTable: 'workouts',
          parentRecordKey: recordKey,
          rememberContent: true,
        })
      }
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
  const typeCheck = validateSyncPullData(tableName, row.data)
  if (typeCheck) return { ok: false, reason: typeCheck }
  const identityCheck = validatePullRowIdentity(tableName, row.recordKey, row.data, false)
  if (identityCheck) return { ok: false, reason: identityCheck }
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
          const tomb = (await tbl(tx, 'syncTombstones').get([
            'routines',
            routineUid,
          ])) as SyncTombstoneRow | undefined
          if (tomb) {
            data.routineId = null
            data.routineDayId = null
            delete data.routineSlug
            delete data.dayIndex
            await rememberDetachedOnTombstone(h, 'routines', routineUid, {
              recordKey: row.recordKey,
              ...(typeof routineDayUid === 'string' && routineDayUid !== ''
                ? { dayKey: routineDayUid }
                : {}),
            })
          } else {
            return { ok: false, reason: 'missing_parent' }
          }
        } else {
          data.routineId = routine.id
          await forgetDetachedWorkout(h, row.recordKey)
          if (typeof routineDayUid === 'string' && routineDayUid !== '') {
            const day = (await tbl(tx, 'routineDays').where('uid').equals(routineDayUid).first()) as Row | undefined
            if (!day) {
              const dayTomb = (await tbl(tx, 'syncTombstones').get([
                'routineDays',
                routineDayUid,
              ])) as SyncTombstoneRow | undefined
              if (dayTomb) {
                data.routineDayId = null
                await rememberDetachedOnTombstone(h, 'routineDays', routineDayUid, {
                  recordKey: row.recordKey,
                })
              } else return { ok: false, reason: 'missing_parent' }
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
          await forgetDetachedWorkout(h, row.recordKey)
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
        await forgetDetachedWorkout(h, row.recordKey)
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

interface ReviveResult {
  ok: boolean
  reason?: string
  row?: Row
  root?: { tableName: string; recordKey: string; id: number }
  revived?: Array<{
    tableName: string
    recordKey: string
    detachedWorkouts?: Array<{ recordKey: string; dayKey?: string }>
  }>
}

const findLocalDescendantCorrection = async (
  h: ApplyHelpers,
  tableName: string,
  existing: Row,
  threshold: string,
): Promise<string | null> => {
  const { tx } = h
  let candidates: Row[] = []
  if (tableName === 'workouts') {
    const workoutId = existing.id as number
    candidates = [
      ...((await tbl(tx, 'workoutSets').where('workoutId').equals(workoutId).toArray()) as Row[]),
      ...((await tbl(tx, 'sessionJournals').where('workoutId').equals(workoutId).toArray()) as Row[]),
    ]
  } else if (tableName === 'routines') {
    const routineId = existing.id as number
    const days = (await tbl(tx, 'routineDays')
      .where('routineId')
      .equals(routineId)
      .toArray()) as Row[]
    const dayIds = days.map((day) => day.id)
    candidates = [...days]
    if (dayIds.length > 0) {
      candidates.push(
        ...((await tbl(tx, 'routineItems')
          .where('routineDayId')
          .anyOf(dayIds as number[])
          .toArray()) as Row[]),
      )
    }
  } else if (tableName === 'routineDays') {
    const dayId = existing.id as number
    candidates = (await tbl(tx, 'routineItems')
      .where('routineDayId')
      .equals(dayId)
      .toArray()) as Row[]
  }
  if (candidates.length === 0) return null
  const outbox = (await tbl(tx, 'syncOutbox').toArray()) as SyncOutboxRow[]
  const outboxTime = new Map<string, string>()
  for (const entry of outbox) {
    if (entry.op !== 'upsert' || entry.status === 'superseded') continue
    outboxTime.set(`${entry.tableName}\u0000${entry.recordKey}`, entry.clientUpdatedAt)
  }
  let best: string | null = null
  for (const row of candidates) {
    const tableGuess =
      row.exerciseId !== undefined || row.setNumber !== undefined
        ? 'workoutSets'
        : row.energy !== undefined
          ? 'sessionJournals'
          : row.dayIndex !== undefined
            ? 'routineDays'
            : 'routineItems'
    const key = recordIdentity(tableGuess, row)
    const ts = maxIsoTimestamp(
      rowUpdatedAtOf(row),
      key ? outboxTime.get(`${tableGuess}\u0000${key}`) : undefined,
    )
    if (ts && isNewerIso(ts, threshold) && (!best || isNewerIso(ts, best))) best = ts
  }
  return best
}

const rememberDetachedOnTombstone = async (
  h: ApplyHelpers,
  parentTable: string,
  parentKey: string,
  entry: { recordKey: string; dayKey?: string },
): Promise<void> => {
  const stone = (await tbl(h.tx, 'syncTombstones').get([parentTable, parentKey])) as
    | SyncTombstoneRow
    | undefined
  if (!stone) return
  const existing = stone.detachedWorkouts ?? []
  if (existing.some((item) => item.recordKey === entry.recordKey)) return
  await tbl(h.tx, 'syncTombstones').put({
    ...stone,
    detachedWorkouts: [...existing, entry],
  })
}

const forgetDetachedWorkout = async (h: ApplyHelpers, workoutKey: string): Promise<void> => {
  const stones = (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]
  for (const stone of stones) {
    if (stone.tableName !== 'routines' && stone.tableName !== 'routineDays') continue
    if (!stone.detachedWorkouts?.some((item) => item.recordKey === workoutKey)) continue
    const next = stone.detachedWorkouts.filter((item) => item.recordKey !== workoutKey)
    await tbl(h.tx, 'syncTombstones').put({
      ...stone,
      detachedWorkouts: next.length > 0 ? next : undefined,
    })
  }
}

const reattachDetachedWorkouts = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  detached: Array<{ recordKey: string; dayKey?: string }> | undefined,
): Promise<void> => {
  if (!detached || detached.length === 0) return
  if (tableName !== 'routines' && tableName !== 'routineDays') return
  const parent = await findLocalByRecordKey(h.tx, tableName, recordKey)
  if (!parent || typeof parent.id !== 'number') return
  for (const item of detached) {
    const workout = await findLocalByRecordKey(h.tx, 'workouts', item.recordKey)
    if (!workout) continue
    const outbox = await getOutboxEntry(h, 'workouts', item.recordKey)
    if (outbox && isLiveOutboxStatus(outbox.status)) continue
    const next: Row = { ...workout }
    if (tableName === 'routines') {
      next.routineId = parent.id
      if (item.dayKey) {
        const day = await findLocalByRecordKey(h.tx, 'routineDays', item.dayKey)
        if (day && typeof day.id === 'number') {
          next.routineDayId = day.id
        }
      }
    } else if (tableName === 'routineDays') {
      next.routineDayId = parent.id
    }
    await tbl(h.tx, 'workouts').put(next)
  }
}

const restoreCascadeRow = async (
  h: ApplyHelpers,
  stone: SyncTombstoneRow,
  parentTable: string,
  parentId: number,
  aliveAt: string,
): Promise<{ id: number; oldId?: number } | null> => {
  if (!stone.content) return null
  const tableName = stone.tableName
  const content = cloneData(stone.content)
  const oldId =
    typeof content.id === 'number' ? content.id : typeof stone.localId === 'number' ? stone.localId : undefined
  let id: number
  if (tableName === 'activeProgram') {
    id = 1
    content.id = 1
    content.routineId = parentId
  } else {
    if (typeof oldId === 'number' && !(await tbl(h.tx, tableName).get(oldId))) id = oldId
    else id = await nextId(h, tableName)
    if (tableName === 'workoutSets' && parentTable === 'workouts') content.workoutId = parentId
    if (tableName === 'sessionJournals' && parentTable === 'workouts') content.workoutId = parentId
    if (tableName === 'routineDays' && parentTable === 'routines') content.routineId = parentId
    if (tableName === 'routineItems' && parentTable === 'routineDays') content.routineDayId = parentId
    content.id = id
  }
  if (typeof oldId === 'number' && oldId !== id && tableName === 'routineDays') {
    // Si el día cambia de id local, los ítems recordados apuntan al id nuevo.
    const stones = (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]
    for (const itemStone of stones) {
      if (
        itemStone.cascadeDeleted &&
        itemStone.tableName === 'routineItems' &&
        itemStone.parentTable === 'routineDays' &&
        itemStone.parentRecordKey === stone.recordKey &&
        itemStone.content &&
        itemStone.content.routineDayId === oldId
      ) {
        await tbl(h.tx, 'syncTombstones').put({
          ...itemStone,
          content: { ...itemStone.content, routineDayId: id },
        })
      }
    }
  }
  const contentTime = typeof content.updatedAt === 'string' ? content.updatedAt : undefined
  const effective = maxIsoTimestamp(aliveAt, contentTime) ?? aliveAt
  content.updatedAt = effective
  await tbl(h.tx, tableName).put(content)
  await tbl(h.tx, 'syncTombstones').delete([tableName, stone.recordKey])
  await markRemoteOrigin(h, tableName, stone.recordKey, effective)
  const uid = typeof content.uid === 'string' ? content.uid : stone.uid
  await enqueueRevivalUpsert(h, tableName, stone.recordKey, uid, effective)
  return { id, oldId }
}

const restoreCascadeChildren = async (
  h: ApplyHelpers,
  parentTable: string,
  parentRecordKey: string,
  parentId: number,
  aliveAt: string,
): Promise<void> => {
  const stones = (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]
  const children = stones
    .filter(
      (stone) =>
        stone.cascadeDeleted === true &&
        stone.parentTable === parentTable &&
        stone.parentRecordKey === parentRecordKey,
    )
    .sort((a, b) => tableOrder(a.tableName) - tableOrder(b.tableName))
  for (const snapshot of children) {
    const stone = (await tbl(h.tx, 'syncTombstones').get([
      snapshot.tableName,
      snapshot.recordKey,
    ])) as SyncTombstoneRow | undefined
    if (!stone || !stone.cascadeDeleted || !stone.content) continue
    const restored = await restoreCascadeRow(h, stone, parentTable, parentId, aliveAt)
    if (!restored) continue
    await restoreCascadeChildren(h, stone.tableName, stone.recordKey, restored.id, aliveAt)
  }
}

const reviveAncestorChainForCorrection = async (
  h: ApplyHelpers,
  parentTable: string,
  parentKey: string,
  correctionTs: string,
): Promise<ReviveResult> => {
  const alive = await findLocalByRecordKey(h.tx, parentTable, parentKey)
  if (alive) {
    const id = typeof alive.id === 'number' ? alive.id : 0
    return {
      ok: true,
      row: alive,
      root: { tableName: parentTable, recordKey: parentKey, id },
      revived: [],
    }
  }
  const stone = (await tbl(h.tx, 'syncTombstones').get([parentTable, parentKey])) as
    | SyncTombstoneRow
    | undefined
  if (!stone) return { ok: false, reason: 'missing_parent' }
  if (!isNewerIso(correctionTs, stone.deletedAt)) return { ok: false, reason: 'parent_deleted' }
  if (!stone.content) return { ok: false, reason: 'parent_deleted' }
  let parentId: number | undefined
  let root: ReviveResult['root']
  let revived: NonNullable<ReviveResult['revived']> = []
  if (stone.parentTable && stone.parentRecordKey) {
    const parentResult = await reviveAncestorChainForCorrection(
      h,
      stone.parentTable,
      stone.parentRecordKey,
      correctionTs,
    )
    if (!parentResult.ok || !parentResult.row) return parentResult
    parentId = parentResult.row.id as number
    root = parentResult.root
    revived = parentResult.revived ?? []
  }
  const tableName = parentTable
  const content = cloneData(stone.content)
  const oldId =
    typeof content.id === 'number' ? content.id : typeof stone.localId === 'number' ? stone.localId : undefined
  let id: number
  if (tableName === 'activeProgram') {
    id = 1
    content.id = 1
    if (typeof parentId === 'number') content.routineId = parentId
  } else {
    if (typeof oldId === 'number' && !(await tbl(h.tx, tableName).get(oldId))) id = oldId
    else id = await nextId(h, tableName)
    if (typeof parentId === 'number') {
      if (tableName === 'workoutSets' || tableName === 'sessionJournals') content.workoutId = parentId
      if (tableName === 'routineDays') content.routineId = parentId
      if (tableName === 'routineItems') content.routineDayId = parentId
    }
    content.id = id
  }
  if (typeof oldId === 'number' && oldId !== id && tableName === 'routineDays') {
    const stones = (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]
    for (const itemStone of stones) {
      if (
        itemStone.cascadeDeleted &&
        itemStone.tableName === 'routineItems' &&
        itemStone.parentTable === 'routineDays' &&
        itemStone.parentRecordKey === stone.recordKey &&
        itemStone.content &&
        itemStone.content.routineDayId === oldId
      ) {
        await tbl(h.tx, 'syncTombstones').put({
          ...itemStone,
          content: { ...itemStone.content, routineDayId: id },
        })
      }
    }
  }
  const contentTime = typeof content.updatedAt === 'string' ? content.updatedAt : undefined
  const effective = maxIsoTimestamp(correctionTs, contentTime) ?? correctionTs
  content.updatedAt = effective
  await tbl(h.tx, tableName).put(content)
  await tbl(h.tx, 'syncTombstones').delete([tableName, stone.recordKey])
  await markRemoteOrigin(h, tableName, stone.recordKey, effective)
  const uid = typeof content.uid === 'string' ? content.uid : stone.uid
  await enqueueRevivalUpsert(h, tableName, stone.recordKey, uid, effective)
  revived.push({
    tableName,
    recordKey: parentKey,
    ...(stone.detachedWorkouts ? { detachedWorkouts: stone.detachedWorkouts } : {}),
  })
  return {
    ok: true,
    row: content,
    root: root ?? { tableName, recordKey: parentKey, id },
    revived,
  }
}

const parentRelationOfChildData = (
  tableName: string,
  data: Record<string, unknown>,
): { parentTable: string; parentKey: string } | null => {
  if (tableName === 'workoutSets' || tableName === 'sessionJournals') {
    const uid = data.workoutUid
    return typeof uid === 'string' && uid !== '' ? { parentTable: 'workouts', parentKey: uid } : null
  }
  if (tableName === 'routineDays') {
    const uid = data.routineUid
    return typeof uid === 'string' && uid !== '' ? { parentTable: 'routines', parentKey: uid } : null
  }
  if (tableName === 'routineItems') {
    const uid = data.routineDayUid
    return typeof uid === 'string' && uid !== ''
      ? { parentTable: 'routineDays', parentKey: uid }
      : null
  }
  if (tableName === 'activeProgram') {
    const uid = data.routineUid
    return typeof uid === 'string' && uid !== ''
      ? { parentTable: 'routines', parentKey: uid }
      : null
  }
  return null
}

const parentOfExistingChild = async (
  h: ApplyHelpers,
  tableName: string,
  existing: Row,
): Promise<{ parentTable: string; parentKey: string; row?: Row; tombstone?: SyncTombstoneRow } | null> => {
  let parentTable: string | undefined
  let fk: unknown
  if (tableName === 'workoutSets' || tableName === 'sessionJournals') {
    parentTable = 'workouts'
    fk = existing.workoutId
  } else if (tableName === 'routineDays') {
    parentTable = 'routines'
    fk = existing.routineId
  } else if (tableName === 'routineItems') {
    parentTable = 'routineDays'
    fk = existing.routineDayId
  } else if (tableName === 'activeProgram') {
    parentTable = 'routines'
    fk = existing.routineId
  }
  if (!parentTable || typeof fk !== 'number') return null
  const row = (await tbl(h.tx, parentTable).get(fk)) as Row | undefined
  if (row) {
    const key = recordIdentity(parentTable, row)
    if (!key) return null
    return { parentTable, parentKey: key, row }
  }
  const stones = (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]
  const tombstone = stones.find(
    (stone) => stone.tableName === parentTable && stone.localId === fk,
  )
  if (tombstone) {
    return { parentTable, parentKey: tombstone.recordKey, tombstone }
  }
  return null
}

type RowProcessOutcome =
  | { kind: 'applied'; remap?: { reason: string } }
  | { kind: 'kept' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'pending'; reason: string }
  | { kind: 'ignored'; reason: string }

const processRow = async (
  h: ApplyHelpers,
  row: NormalizedSyncPullRow,
): Promise<RowProcessOutcome> => {
  const { tx } = h
  const tableName = row.tableName
  const recordKey = row.recordKey
  if (!identityKindOf(tableName)) return { kind: 'blocked', reason: 'unknown_table' }
  const identityCheck = validatePullRowIdentity(tableName, recordKey, row.data, row.deleted)
  if (identityCheck) return { kind: 'blocked', reason: identityCheck }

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
    const deletedAt = row.deletedAt ?? row.clientUpdatedAt
    if (row.data.deletedByParent === true) {
      const parentInfo = existing
        ? await parentOfExistingChild(h, tableName, existing)
        : null
      if (!parentInfo) {
        await deleteRecordWithCascade(h, tableName, recordKey, existing, row.data, {
          deletedAt,
          cascade: true,
          rememberContent: Boolean(existing),
        })
        return { kind: 'applied' }
      }
      const parentTs = rowUpdatedAtOf(parentInfo.row)
      const cascadeDecision = decideParentChild({
        event: 'child_delete',
        incomingTimestamp: deletedAt,
        incomingCascade: true,
        local: existing
          ? {
              exists: true,
              alive: true,
              timestamp: rowUpdatedAtOf(existing) ?? null,
              origin: outbox
                ? outbox.status === 'sent'
                  ? 'sent'
                  : isLiveOutboxStatus(outbox.status)
                    ? 'pending'
                    : 'none'
                : 'none',
              contentAvailable: true,
            }
          : null,
        parent: parentInfo.row
          ? {
              exists: true,
              alive: true,
              timestamp: parentTs ?? null,
              contentAvailable: true,
            }
          : parentInfo.tombstone
            ? {
                exists: true,
                alive: false,
                timestamp: parentInfo.tombstone.deletedAt,
                cascade: parentInfo.tombstone.cascadeDeleted === true,
                contentAvailable: Boolean(parentInfo.tombstone.content),
              }
            : null,
      })
      if (
        (cascadeDecision === 'revive_child_with_parent' ||
          cascadeDecision === 'ignore_cascade_delete') &&
        parentInfo.row
      ) {
        if (existing) {
          const effective =
            maxIsoTimestamp(parentTs, rowUpdatedAtOf(existing)) ?? (parentTs as string)
          const updated: Row = { ...existing, updatedAt: effective }
          if (tableName === 'workoutSets' && typeof existing.exerciseId === 'number') {
            h.affectedExercises.add(existing.exerciseId)
          }
          await tbl(tx, tableName).put(updated)
          await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
          await supersedeOutbox(h, tableName, recordKey)
          await syncOriginMarkerIfPresent(h, tableName, recordKey, effective)
          await enqueueRevivalUpsert(
            h,
            tableName,
            recordKey,
            typeof existing.uid === 'string' ? existing.uid : undefined,
            effective,
          )
          return { kind: 'applied' }
        }
        return { kind: 'kept' }
      }
      if (existing) {
        const existingTs = rowUpdatedAtOf(existing)
        if (existingTs && isNewerIso(existingTs, deletedAt)) {
          const revived = await reviveAncestorChainForCorrection(
            h,
            parentInfo.parentTable,
            parentInfo.parentKey,
            existingTs,
          )
          if (revived.ok && revived.root) {
            await restoreCascadeChildren(
              h,
              revived.root.tableName,
              revived.root.recordKey,
              revived.root.id,
              existingTs,
            )
            for (const item of revived.revived ?? []) {
              await reattachDetachedWorkouts(
                h,
                item.tableName,
                item.recordKey,
                item.detachedWorkouts,
              )
            }
            if (
              revived.root.tableName !== parentInfo.parentTable ||
              revived.root.recordKey !== parentInfo.parentKey
            ) {
              const directParent = await findLocalByRecordKey(
                tx,
                parentInfo.parentTable,
                parentInfo.parentKey,
              )
              if (directParent && typeof directParent.id === 'number') {
                await restoreCascadeChildren(
                  h,
                  parentInfo.parentTable,
                  parentInfo.parentKey,
                  directParent.id,
                  existingTs,
                )
              }
            }
            return { kind: 'kept' }
          }
        }
      }
      await deleteRecordWithCascade(
        h,
        tableName,
        recordKey,
        existing,
        { ...row.data, deletedByParent: true },
        {
          deletedAt,
          cascade: true,
          parentTable: parentInfo.parentTable,
          parentRecordKey: parentInfo.parentKey,
          rememberContent: Boolean(existing),
        },
      )
      return { kind: 'applied' }
    }

    if (PARENT_TABLES.has(tableName) && existing) {
      const correction = await findLocalDescendantCorrection(h, tableName, existing, deletedAt)
      const decision = decideParentChild({
        event: 'parent_delete',
        incomingTimestamp: deletedAt,
        local: {
          exists: true,
          alive: true,
          timestamp: rowUpdatedAtOf(existing) ?? null,
          origin: outbox
            ? outbox.status === 'sent'
              ? 'sent'
              : isLiveOutboxStatus(outbox.status)
                ? 'pending'
                : 'none'
            : 'none',
          contentAvailable: true,
        },
        childCorrectionTimestamp: correction,
      })
      if (decision === 'keep_parent_and_revive' && correction) {
        const effective =
          maxIsoTimestamp(correction, rowUpdatedAtOf(existing)) ?? correction
        await tbl(tx, tableName).put({ ...existing, updatedAt: effective })
        await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
        await enqueueRevivalUpsert(
          h,
          tableName,
          recordKey,
          typeof existing.uid === 'string' ? existing.uid : undefined,
          effective,
        )
        return { kind: 'applied' }
      }
    }
    await deleteRecordWithCascade(h, tableName, recordKey, existing, row.data, {
      deletedAt,
      cascade: false,
      rememberContent: Boolean(existing),
    })
    return { kind: 'applied' }
  }

  let existing = await findLocalByRecordKey(tx, tableName, recordKey)
  const parentRel = parentRelationOfChildData(tableName, row.data)
  if (parentRel) {
    const parentAlive = await findLocalByRecordKey(
      tx,
      parentRel.parentTable,
      parentRel.parentKey,
    )
    let parentTombstone: SyncTombstoneRow | undefined
    if (!parentAlive) {
      parentTombstone = (await tbl(tx, 'syncTombstones').get([
        parentRel.parentTable,
        parentRel.parentKey,
      ])) as SyncTombstoneRow | undefined
    }
    const decision = decideParentChild({
      event: 'child_alive',
      incomingTimestamp: row.clientUpdatedAt,
      local: existing
        ? {
            exists: true,
            alive: true,
            timestamp: rowUpdatedAtOf(existing) ?? null,
            origin: outbox
              ? outbox.status === 'sent'
                ? 'sent'
                : isLiveOutboxStatus(outbox.status)
                  ? 'pending'
                  : 'none'
              : 'none',
            contentAvailable: true,
          }
        : null,
      parent: parentAlive
        ? {
            exists: true,
            alive: true,
            timestamp: rowUpdatedAtOf(parentAlive) ?? null,
            contentAvailable: true,
          }
        : parentTombstone
          ? {
              exists: true,
              alive: false,
              timestamp: parentTombstone.deletedAt,
              cascade: parentTombstone.cascadeDeleted === true,
              contentAvailable: Boolean(parentTombstone.content),
            }
          : null,
      parentContentAvailable: Boolean(parentTombstone?.content),
    })
    if (decision === 'revive_parent_and_children') {
      const revived = await reviveAncestorChainForCorrection(
        h,
        parentRel.parentTable,
        parentRel.parentKey,
        row.clientUpdatedAt,
      )
      if (revived.ok && revived.root) {
        await restoreCascadeChildren(
          h,
          revived.root.tableName,
          revived.root.recordKey,
          revived.root.id,
          row.clientUpdatedAt,
        )
        for (const item of revived.revived ?? []) {
          await reattachDetachedWorkouts(
            h,
            item.tableName,
            item.recordKey,
            item.detachedWorkouts,
          )
        }
        if (
          revived.root.tableName !== parentRel.parentTable ||
          revived.root.recordKey !== parentRel.parentKey
        ) {
          const directParent = await findLocalByRecordKey(
            tx,
            parentRel.parentTable,
            parentRel.parentKey,
          )
          if (directParent && typeof directParent.id === 'number') {
            await restoreCascadeChildren(
              h,
              parentRel.parentTable,
              parentRel.parentKey,
              directParent.id,
              row.clientUpdatedAt,
            )
          }
        }
      }
      existing = await findLocalByRecordKey(tx, tableName, recordKey)
    }
  }
  const preparedResult = await prepareUpsert(h, row)
  if (!preparedResult.ok) {
    if (preparedResult.reason === 'parent_deleted') {
      return { kind: 'pending', reason: 'parent_deleted' }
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
    const saved = { ...data, id: 1, uid: existingUid, userId }
    await tbl(tx, 'profile').put(saved)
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

  const oldTombstone = (await tbl(tx, 'syncTombstones').get([tableName, recordKey])) as
    | SyncTombstoneRow
    | undefined
  let id: number
  if (typeof existing?.id === 'number') id = existing.id
  else if (
    typeof oldTombstone?.localId === 'number' &&
    !(await tbl(tx, tableName).get(oldTombstone.localId))
  ) {
    id = oldTombstone.localId
  } else id = await nextId(h, tableName)
  const next: Row = { ...data, id }

  if (tableName === 'achievementClaims') next.claimKey = recordKey
  if (tableName === 'periodizationPlans') {
    const existingActive = existing?.isActive === true
    delete next.isActive
    next.isActive = existingActive
  }

  if (TABLES_WITH_UID_INDEX.has(tableName)) {
    const uid = await chooseUid(h, tableName, kind, recordKey, existing, data.uid)
    next.uid = uid
  } else {
    delete next.uid
  }

  const oldExerciseId =
    tableName === 'workoutSets' && typeof existing?.exerciseId === 'number'
      ? existing.exerciseId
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
  const savedUpdatedAt =
    typeof next.updatedAt === 'string' ? next.updatedAt : row.clientUpdatedAt
  await markRemoteOrigin(h, tableName, recordKey, savedUpdatedAt)
  if (PARENT_TABLES.has(tableName)) {
    const aliveTs =
      maxIsoTimestamp(row.clientUpdatedAt, typeof next.updatedAt === 'string' ? next.updatedAt : undefined) ??
      row.clientUpdatedAt
    await restoreCascadeChildren(h, tableName, recordKey, id, aliveTs)
    await reattachDetachedWorkouts(
      h,
      tableName,
      recordKey,
      oldTombstone?.detachedWorkouts,
    )
  }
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
      const pending = new Map<string, SyncPullRetryState>()
      const initialPendingKeys = new Set<string>()
      for (const candidate of stateRows) {
        if (candidate.key.startsWith(RETRY_PREFIX) && candidate.pullRetry) {
          retries.set(candidate.key, candidate.pullRetry)
          initialRetryKeys.add(candidate.key)
        } else if (candidate.key.startsWith(PENDING_PREFIX) && candidate.pendingChild) {
          pending.set(candidate.key, candidate.pendingChild)
          initialPendingKeys.add(candidate.key)
        }
      }
      const touchedRetryKeys = new Set<string>()
      const pendingKeyOf = (tableName: string, recordKey: string): string =>
        `${PENDING_PREFIX}${encodeURIComponent(tableName)}:${encodeURIComponent(recordKey)}`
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
        const pKey = pendingKeyOf(row.tableName, row.recordKey)
        touchedRetryKeys.add(retryKey)
        const outcome = await processRow(helpers, row)
        if (outcome.kind === 'applied') {
          applied += 1
          retries.delete(retryKey)
          pending.delete(pKey)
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
          pending.delete(pKey)
        } else if (outcome.kind === 'pending') {
          retries.delete(retryKey)
          const existingPending = pending.get(pKey)
          pending.set(
            pKey,
            retryFromNormalized(
              row,
              'blocked',
              outcome.reason,
              existingPending?.firstSeenAt ?? nowIso,
              nowIso,
            ),
          )
        } else {
          const existingRetry = retries.get(retryKey)
          pending.delete(pKey)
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

      // Hijos vivos recordados con el padre borrado/ausente: se reintentan cuando
      // el padre vuelve en esta u otra página; si sigue ausente se conservan aparte.
      const pendingEntries = [...pending.entries()].sort((a, b) => {
        const [keyA, valueA] = a
        const [keyB, valueB] = b
        const order = tableOrder(valueA.tableName) - tableOrder(valueB.tableName)
        if (order !== 0) return order
        if (valueA.revision !== valueB.revision) return valueA.revision - valueB.revision
        return keyA.localeCompare(keyB)
      })
      for (const [key, entry] of pendingEntries) {
        if (!pending.has(key)) continue
        const normalized = normalizedFromRetry(entry)
        if (!normalized) continue
        const parentRel = parentRelationOfChildData(normalized.tableName, normalized.data)
        if (parentRel) {
          const parentRow = await findLocalByRecordKey(
            tx,
            parentRel.parentTable,
            parentRel.parentKey,
          )
          if (!parentRow) {
            const parentStone = await tbl(tx, 'syncTombstones').get([
              parentRel.parentTable,
              parentRel.parentKey,
            ])
            if (parentStone) continue
          }
        }
        const outcome = await processRow(helpers, normalized)
        if (outcome.kind === 'applied') {
          applied += 1
          pending.delete(key)
        } else if (outcome.kind === 'kept' || outcome.kind === 'ignored') {
          kept += 1
          pending.delete(key)
        } else if (outcome.kind === 'pending') {
          const previousState = stateRows.find((candidate) => candidate.key === key)?.pendingChild
          if (!previousState || previousState.reason !== outcome.reason) {
            pending.set(
              key,
              retryFromNormalized(
                normalized,
                'blocked',
                outcome.reason,
                entry.firstSeenAt,
                nowIso,
              ),
            )
          } else if (!pending.get(key)) {
            pending.set(key, entry)
          }
        } else {
          const next = retryFromNormalized(
            normalized,
            entry.kind === 'remap' ? 'remap' : 'blocked',
            outcome.reason,
            entry.firstSeenAt,
            nowIso,
          )
          retries.set(retryKeyOf(normalized.tableName, normalized.recordKey), next)
          pending.delete(key)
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
      for (const key of initialPendingKeys) {
        if (!pending.has(key)) await tbl(tx, 'syncState').delete(key)
      }
      for (const [key, item] of pending) {
        const previous = stateRows.find((candidate) => candidate.key === key)?.pendingChild
        if (!previous || JSON.stringify(previous) !== JSON.stringify(item)) {
          await tbl(tx, 'syncState').put({ key, pendingChild: item } as SyncStateRow)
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
