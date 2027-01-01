// F150 U5: motor de bajada (sync_pull) y aplicacion de cambios remotos. Un ciclo
// pagina con cursor por tabla, aplica cada pagina en UNA transaccion marcada
// (markRemoteApplyTransaction: sin outbox, sin re-estampa de updatedAt) en orden
// padre->hijo, resuelve conflictos C7 contra la outbox viva, remapea referencias y
// reconstruye PRs solo de lo afectado. Sin disparadores ni UI.
import type { Transaction } from 'dexie'
import { FOOD_SEED } from '@/domain/nutrition'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import { isSyncedMetaKey } from '@/domain/metaKeys'
import {
  isAchievementCounterMapKey,
  mergeAchievementCounterObject,
} from '@/domain/achievementCounterMerge'
import { identityKindOf, recordIdentity } from '@/domain/recordIdentity'
import {
  SYNC_PUSH_ORDER,
  buildSyncTombstoneData,
  buildUpsertOutboxRow,
  isLiveOutboxStatus,
  detachedWorkoutKey,
  parkedLocalKey,
  shouldSyncRow,
  type SyncOutboxRow,
  type SyncParkedLocal,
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
import { cascadeIdOf, resolveSyncCascade, type SyncCascadeParent, type SyncCascadeRecord } from '@/domain/syncParentChild'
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
import {
  normalizeSyncPullData,
  normalizeSyncTimestamp,
  syncOptionalTimestampsEqual,
  syncTimestampsEqual,
} from '@/domain/syncPull'
import { normalizeSyncTransportError } from './transportError'
import {
  readInitialPullHold,
  releaseInitialPullHold,
  startInitialPullHold,
} from './initialPullHold'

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
const CASCADE_TABLES = new Set([
  'workouts',
  'workoutSets',
  'routines',
  'routineDays',
  'routineItems',
  'sessionJournals',
  'activeProgram',
])
const detachedKeyOf = (tableName: string, recordKey: string): string =>
  `detached:${encodeURIComponent(tableName)}:${encodeURIComponent(recordKey)}`
const pendingKeyOf = (tableName: string, recordKey: string): string =>
  `${PENDING_PREFIX}${encodeURIComponent(tableName)}:${encodeURIComponent(recordKey)}`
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

const enqueueRevivalUpsert = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  uid: string | undefined,
  timestamp: string,
): Promise<void> => {
  const existing = await getOutboxEntry(h, tableName, recordKey)
  const entry = {
    ...buildUpsertOutboxRow(existing, {
      tableName,
      recordKey,
      uid,
      clientUpdatedAt: timestamp,
      createdAt: h.nowIso,
    }),
    revival: true,
  }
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
    data: normalizeSyncPullData(retry.data),
    deleted: retry.deleted,
    deletedAt: retry.deletedAt ? normalizeSyncTimestamp(retry.deletedAt) : null,
    clientUpdatedAt: normalizeSyncTimestamp(retry.clientUpdatedAt),
    serverUpdatedAt: retry.serverUpdatedAt ? normalizeSyncTimestamp(retry.serverUpdatedAt) : null,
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
    ...(isRecord(rec.data) ? { data: normalizeSyncPullData(rec.data) } : {}),
    deleted: rec.deleted === true,
    deletedAt: typeof rec.deleted_at === 'string' ? normalizeSyncTimestamp(rec.deleted_at) : null,
    ...(typeof rec.client_updated_at === 'string'
      ? { clientUpdatedAt: normalizeSyncTimestamp(rec.client_updated_at) }
      : {}),
    ...(typeof rec.server_updated_at === 'string'
      ? { serverUpdatedAt: normalizeSyncTimestamp(rec.server_updated_at) }
      : {}),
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
  pending?: Map<string, SyncPullRetryState>
  // S11: identidad del padre resuelta en el momento en que la fila viva se oculta.
  hiddenParentKeys?: Map<string, string>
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
  // No reutilizar un id local que todavía referencia un tombstone de otro
  // registro: la relación padre→hijo se resuelve por id local y se confundiría.
  let maxStoneId = 0
  const stones = (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]
  for (const stone of stones) {
    if (stone.tableName === tableName && typeof stone.localId === 'number' && stone.localId > maxStoneId) {
      maxStoneId = stone.localId
    }
  }
  const next = Math.max(floor, lastId, maxStoneId) + 1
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

// F150 T4h (S10): la única hora aceptada de un registro es la efectiva del servidor.
// Si la outbox recordaba una hora cruda recortada (reloj adelantado), se reemplaza
// por la efectiva para que una edición local posterior no herede un piso futuro.
const noteServerTime = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  effectiveAt: string,
): Promise<void> => {
  const entry = await getOutboxEntry(h, tableName, recordKey)
  if (!entry || entry.lastAckedAt === effectiveAt) return
  await tbl(h.tx, 'syncOutbox').put({ ...entry, lastAckedAt: effectiveAt } as SyncOutboxRow)
}

// F150 T4h (S10): una fila remota recordada (pendingChild, padre borrado/ausente)
// manda sobre la copia local que reemplaza; su hora efectiva es la del servidor y la
// copia viva o apartada toma esa hora (el updatedAt crudo puede venir adelantado).
const adoptServerTimeForHidden = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  effectiveAt: string,
): Promise<void> => {
  const local = await findLocalByRecordKey(h.tx, tableName, recordKey)
  if (
    local &&
    typeof local.id !== 'undefined' &&
    (typeof local.updatedAt !== 'string' || !syncTimestampsEqual(local.updatedAt, effectiveAt))
  ) {
    await tbl(h.tx, tableName).put({ ...local, updatedAt: effectiveAt })
  }
  const parkedKey = parkedLocalKey(tableName, recordKey)
  const state = (await tbl(h.tx, 'syncState').get(parkedKey)) as SyncStateRow | undefined
  const parked = state?.parkedLocal
  if (parked && !syncTimestampsEqual(parked.updatedAt, effectiveAt)) {
    await tbl(h.tx, 'syncState').put({
      ...state,
      key: parkedKey,
      parkedLocal: {
        ...parked,
        updatedAt: effectiveAt,
        row: { ...parked.row, updatedAt: effectiveAt },
      },
    } as SyncStateRow)
  }
}

interface StoreTombstoneOptions {
  content?: Row
  localId?: number
  detachedWorkouts?: Array<{ recordKey: string; dayKey?: string }>
  parentTable?: string
  parentRecordKey?: string
  routineKey?: string
  dayKey?: string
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
  const identityData = buildSyncTombstoneData(tableName, recordKey, data)
  const previousPushedAt =
    existing &&
    typeof existing.pushedAt === 'string' &&
    typeof existing.deletedAt === 'string' &&
    syncTimestampsEqual(existing.deletedAt, deletedAt)
      ? existing.pushedAt
      : undefined
  const content = options.content ?? existing?.content
  const localId =
    typeof options.localId === 'number' ? options.localId : existing?.localId
  const detachedWorkouts =
    options.detachedWorkouts ??
    (existing && syncOptionalTimestampsEqual(existing.deletedAt, deletedAt)
      ? existing.detachedWorkouts
      : undefined)
  const parentTable = options.parentTable ?? existing?.parentTable
  const parentRecordKey = options.parentRecordKey ?? existing?.parentRecordKey
  const routineKey = options.routineKey ?? existing?.routineKey
  const dayKey = options.dayKey ?? existing?.dayKey
  const stone: SyncTombstoneRow = {
    tableName,
    recordKey,
    ...(uid ? { uid } : {}),
    deletedAt,
    ...(Object.keys(identityData).length > 0 ? { data: identityData } : {}),
    pushedAt: previousPushedAt ?? h.nowIso,
    ...(content ? { content: cloneData(content) } : {}),
    ...(typeof localId === 'number' ? { localId } : {}),
    ...(detachedWorkouts && detachedWorkouts.length > 0 ? { detachedWorkouts } : {}),
    ...(parentTable && parentRecordKey ? { parentTable, parentRecordKey } : {}),
    ...(routineKey ? { routineKey } : {}),
    ...(dayKey ? { dayKey } : {}),
  }
  await table.put(stone)
}

const storeDetachedWorkout = async (
  h: ApplyHelpers,
  workoutKey: string,
  routineKey: string | undefined,
  dayKey: string | undefined,
): Promise<void> => {
  const key = detachedWorkoutKey(workoutKey)
  const existing = (await tbl(h.tx, 'syncState').get(key)) as SyncStateRow | undefined
  const next = {
    ...(existing?.detachedWorkout?.routineKey || routineKey
      ? { routineKey: existing?.detachedWorkout?.routineKey ?? routineKey }
      : {}),
    ...(existing?.detachedWorkout?.dayKey || dayKey
      ? { dayKey: existing?.detachedWorkout?.dayKey ?? dayKey }
      : {}),
  }
  await tbl(h.tx, 'syncState').put({ key, detachedWorkout: next } as SyncStateRow)
}

// S10: un borrado propio (de servidor o local) solo afecta a su fila. Los
// hijos se ocultan o reaparecen por el resolutor de cascada, nunca borrando
// filas ajenas. El vínculo de entrenos a rutina borrada se deduce localmente
// sin tocar su hora ni encolarlo.
const applyOwnDelete = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  existing: Row | undefined,
  remoteData: Row | undefined,
  deletedAt: string,
): Promise<void> => {
  const kind = identityKindOf(tableName)
  const source = existing ?? remoteData ?? {}
  const uid =
    typeof existing?.uid === 'string' && existing.uid !== ''
      ? existing.uid
      : kind === 'uid'
        ? recordKey
        : typeof remoteData?.uid === 'string'
          ? remoteData.uid
          : undefined
  const localId = typeof existing?.id === 'number' ? existing.id : undefined
  let parentTable: string | undefined
  let parentRecordKey: string | undefined
  let routineKey: string | undefined
  let dayKey: string | undefined
  if (existing && tableName === 'routineDays') {
    const parent = await localParentOfRow(h, tableName, existing)
    if (parent) {
      parentTable = parent.tableName
      parentRecordKey = parent.recordKey
    }
  }
  if (existing && tableName === 'workouts') {
    if (typeof existing.routineId === 'number' && existing.routineId >= CUSTOM_ID_BASE) {
      const routine = (await tbl(h.tx, 'routines').get(existing.routineId)) as Row | undefined
      routineKey = routine ? recordIdentity('routines', routine) ?? undefined : undefined
      if (!routineKey) routineKey = h.hiddenParentKeys?.get(`routines:${existing.routineId}`)
    }
    if (!routineKey && typeof existing.routineLinkUid === 'string') routineKey = existing.routineLinkUid
    if (typeof existing.routineDayId === 'number' && existing.routineDayId >= CUSTOM_ID_BASE) {
      const day = (await tbl(h.tx, 'routineDays').get(existing.routineDayId)) as Row | undefined
      dayKey = day ? recordIdentity('routineDays', day) ?? undefined : undefined
      if (!dayKey) dayKey = h.hiddenParentKeys?.get(`routineDays:${existing.routineDayId}`)
    }
    if (!dayKey && typeof existing.routineDayLinkUid === 'string') dayKey = existing.routineDayLinkUid
  }
  if (existing) await recordHiddenParent(h, tableName, existing)
  if (existing) await deleteLocalRow(h.tx, tableName, existing, recordKey)
  await storeTombstone(h, tableName, recordKey, uid, source, deletedAt, {
    ...(existing && (PARENT_TABLES.has(tableName) || tableName === 'activeProgram')
      ? { content: existing }
      : {}),
    ...(typeof localId === 'number' ? { localId } : {}),
    ...(parentTable && parentRecordKey ? { parentTable, parentRecordKey } : {}),
    ...(routineKey ? { routineKey } : {}),
    ...(dayKey ? { dayKey } : {}),
  })
  await supersedeOutbox(h, tableName, recordKey)
  if (!existing) return

  if (tableName === 'routines' || tableName === 'routineDays') {
    const routineId = tableName === 'routines' ? (existing.id as number) : undefined
    const dayId = tableName === 'routineDays' ? (existing.id as number) : undefined
    const dayIds = new Set<number>()
    const dayKeyById = new Map<number, string>()
    if (routineId !== undefined) {
      const days = (await tbl(h.tx, 'routineDays')
        .where('routineId')
        .equals(routineId)
        .toArray()) as Row[]
      for (const day of days) {
        if (typeof day.id === 'number') {
          dayIds.add(day.id)
          const key = recordIdentity('routineDays', day)
          if (key) dayKeyById.set(day.id, key)
        }
      }
    }
    const routineKeyForDay = async (workout: Row): Promise<string | undefined> => {
      if (typeof workout.routineId !== 'number') return undefined
      const routine = (await tbl(h.tx, 'routines').get(workout.routineId)) as Row | undefined
      return routine ? recordIdentity('routines', routine) ?? undefined : undefined
    }
    const workouts = (await tbl(h.tx, 'workouts').toArray()) as Row[]
    const detached: Array<{ recordKey: string; dayKey?: string }> = []
    for (const workout of workouts) {
      const matchesRoutine =
        routineId !== undefined &&
        (workout.routineId === routineId || dayIds.has(workout.routineDayId as number))
      const matchesDay = dayId !== undefined && workout.routineDayId === dayId
      if (!matchesRoutine && !matchesDay) continue
      const workoutKey = recordIdentity('workouts', workout)
      const dayKey = dayKeyById.get(workout.routineDayId as number)
      if (workoutKey) {
        detached.push({ recordKey: workoutKey, ...(dayKey ? { dayKey } : {}) })
        if (routineId !== undefined) {
          await storeDetachedWorkout(h, workoutKey, recordKey, dayKey)
        } else {
          const routineKey = await routineKeyForDay(workout)
          await storeDetachedWorkout(h, workoutKey, routineKey, recordKey)
        }
      }
      const routineKey = routineId !== undefined ? recordKey : await routineKeyForDay(workout)
      const next: Row = { ...workout }
      if (routineKey) next.routineLinkUid = routineKey
      if (dayKey) next.routineDayLinkUid = dayKey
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
        tableName,
        recordKey,
      ])) as SyncTombstoneRow | undefined
      if (currentStone) {
        await tbl(h.tx, 'syncTombstones').put({
          ...currentStone,
          detachedWorkouts: [...(currentStone.detachedWorkouts ?? []), ...detached],
        })
        await tbl(h.tx, 'syncState').put({
          key: detachedKeyOf(tableName, recordKey),
          detachedWorkouts: [...(currentStone.detachedWorkouts ?? []), ...detached],
        } as SyncStateRow)
      }
    }
    return
  }
  if (tableName === 'workouts' && typeof existing.uid === 'string' && existing.uid !== '') {
    await tbl(h.tx, 'workoutHeartRates').where('workoutUid').equals(existing.uid).delete()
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
  // F150 T4h (S10): la única hora que queda en el teléfono tras aplicar una fila
  // remota es la efectiva del servidor (client_updated_at); el updatedAt crudo que
  // viajaba dentro de data pudo venir de un reloj adelantado y no se conserva.
  data.updatedAt = row.clientUpdatedAt

  if (tableName === 'meta') {
    if (!isSyncedMetaKey(row.recordKey)) return { ok: false, reason: 'unknown_meta_key' }
    data.key = row.recordKey
    return { ok: true, prepared: { data } }
  }
  if (tableName === 'profile') {
    delete data.userId
    delete data.uid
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
            data.routineLinkUid = routineUid
            if (typeof routineDayUid === 'string' && routineDayUid !== '') {
              data.routineDayLinkUid = routineDayUid
            }
            await rememberDetachedOnTombstone(h, 'routines', routineUid, {
              recordKey: row.recordKey,
              ...(typeof routineDayUid === 'string' && routineDayUid !== ''
                ? { dayKey: routineDayUid }
                : {}),
            })
            await storeDetachedWorkout(
              h,
              row.recordKey,
              routineUid,
              typeof routineDayUid === 'string' && routineDayUid !== '' ? routineDayUid : undefined,
            )
          } else {
            return { ok: false, reason: 'missing_parent' }
          }
        } else {
          data.routineId = routine.id
          await forgetDetachedWorkout(h, row.recordKey)
          await tbl(h.tx, 'syncState').delete(detachedWorkoutKey(row.recordKey))
          if (typeof routineDayUid === 'string' && routineDayUid !== '') {
            const day = (await tbl(tx, 'routineDays').where('uid').equals(routineDayUid).first()) as Row | undefined
            if (!day) {
              const dayTomb = (await tbl(tx, 'syncTombstones').get([
                'routineDays',
                routineDayUid,
              ])) as SyncTombstoneRow | undefined
              if (dayTomb) {
                data.routineDayId = null
                data.routineDayLinkUid = routineDayUid
                await rememberDetachedOnTombstone(h, 'routineDays', routineDayUid, {
                  recordKey: row.recordKey,
                })
                await storeDetachedWorkout(h, row.recordKey, routineUid, routineDayUid)
              } else return { ok: false, reason: 'missing_parent' }
            } else {
              data.routineDayId = day.id
              delete data.routineDayLinkUid
            }
          } else {
            data.routineDayId = null
          }
          delete data.routineLinkUid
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
          await tbl(h.tx, 'syncState').delete(detachedWorkoutKey(row.recordKey))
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
          if (localFood && typeof localFood.id === 'number') {
            item.foodId = localFood.id
          } else {
            // El alimento propio ya no existe (borrado): la comida conserva sus
            // macros y su foodKey, sin apuntar a otro alimento que reutilice el id.
            delete item.foodId
          }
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

  return { ok: true, prepared: { data } }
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
): Promise<boolean> => {
  if (!detached || detached.length === 0) return true
  if (tableName !== 'routines' && tableName !== 'routineDays') return true
  const parent = await findLocalByRecordKey(h.tx, tableName, recordKey)
  if (!parent || typeof parent.id !== 'number') return false
  let allAttached = true
  for (const item of detached) {
    const workout = await findLocalByRecordKey(h.tx, 'workouts', item.recordKey)
    if (!workout) continue
    const next: Row = { ...workout }
    let attachedDay = true
    if (tableName === 'routines') {
      next.routineId = parent.id
      delete next.routineLinkUid
      if (item.dayKey) {
        const day = await findLocalByRecordKey(h.tx, 'routineDays', item.dayKey)
        if (day && typeof day.id === 'number') {
          next.routineDayId = day.id
          delete next.routineDayLinkUid
        } else {
          attachedDay = false
          allAttached = false
          next.routineDayLinkUid = item.dayKey
        }
      }
    } else if (tableName === 'routineDays') {
      next.routineDayId = parent.id
      delete next.routineDayLinkUid
    }
    await tbl(h.tx, 'workouts').put(next)
    if (attachedDay) {
      await tbl(h.tx, 'syncState').delete(detachedWorkoutKey(item.recordKey))
    }
  }
  return allAttached
}

const recordHiddenParent = async (
  h: ApplyHelpers,
  tableName: string,
  row: Row,
): Promise<SyncCascadeParent | null> => {
  const key = recordIdentity(tableName, row)
  if (!key) return null
  if (typeof row.id === 'number') {
    if (!h.hiddenParentKeys) h.hiddenParentKeys = new Map()
    h.hiddenParentKeys.set(`${tableName}:${row.id}`, key)
  }
  return { tableName, recordKey: key }
}

const detachedListForParent = async (
  h: ApplyHelpers,
  tableName: string,
  recordKey: string,
  extra?: Array<{ recordKey: string; dayKey?: string }>,
): Promise<Array<{ recordKey: string; dayKey?: string }>> => {
  const merged: Array<{ recordKey: string; dayKey?: string }> = []
  const add = (entry: { recordKey: string; dayKey?: string }): void => {
    if (!merged.some((item) => item.recordKey === entry.recordKey && item.dayKey === entry.dayKey)) {
      merged.push(entry)
    }
  }
  for (const entry of extra ?? []) add(entry)
  for (const state of (await tbl(h.tx, 'syncState').toArray()) as SyncStateRow[]) {
    if (state.detachedWorkout && state.key.startsWith('detachedWorkout:')) {
      const link = state.detachedWorkout
      const matches =
        (tableName === 'routines' && link.routineKey === recordKey) ||
        (tableName === 'routineDays' && link.dayKey === recordKey)
      if (matches) {
        const workoutKey = decodeURIComponent(state.key.slice('detachedWorkout:'.length))
        add({ recordKey: workoutKey, ...(link.dayKey ? { dayKey: link.dayKey } : {}) })
      }
    }
    if (state.detachedWorkouts && state.key.startsWith('detached:')) {
      const rest = state.key.slice('detached:'.length)
      const sep = rest.indexOf(':')
      if (sep < 0) continue
      const stateTable = decodeURIComponent(rest.slice(0, sep))
      const stateKey = decodeURIComponent(rest.slice(sep + 1))
      if (stateTable === tableName && stateKey === recordKey) {
        for (const entry of state.detachedWorkouts) add(entry)
      }
    }
  }
  return merged
}

const localParentOfRow = async (
  h: ApplyHelpers,
  tableName: string,
  row: Row,
): Promise<SyncCascadeParent | null> => {
  const lookupParent = async (
    parentTable: string,
    fk: unknown,
  ): Promise<SyncCascadeParent | null> => {
    if (typeof fk !== 'number') return null
    // S11: una fila viva resuelve su padre contra filas vivas. Si el padre se ocultó
    // en esta misma transacción, se usa la identidad ya resuelta al ocultarlo.
    const parentRow = (await tbl(h.tx, parentTable).get(fk)) as Row | undefined
    if (parentRow) {
      const key = recordIdentity(parentTable, parentRow)
      return key ? { tableName: parentTable, recordKey: key } : null
    }
    const hidden = h.hiddenParentKeys?.get(`${parentTable}:${fk}`)
    if (hidden) return { tableName: parentTable, recordKey: hidden }
    // El padre se ocultó en un ciclo anterior: la referencia quedó grabada en su
    // tombstone/copia apartada (si hay una fila viva con ese número, ya ganó arriba).
    let latestStone: SyncTombstoneRow | undefined
    for (const stone of (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]) {
      if (stone.tableName !== parentTable || stone.localId !== fk) continue
      if (!latestStone || compareSyncTimestamps(stone.deletedAt, latestStone.deletedAt) > 0) {
        latestStone = stone
      }
    }
    if (latestStone) return { tableName: parentTable, recordKey: latestStone.recordKey }
    let latestParked: SyncParkedLocal | undefined
    for (const state of (await tbl(h.tx, 'syncState').toArray()) as SyncStateRow[]) {
      const parked = state.parkedLocal
      if (!parked || parked.tableName !== parentTable) continue
      if (parked.row.id !== fk) continue
      if (!latestParked || compareSyncTimestamps(parked.updatedAt, latestParked.updatedAt) > 0) {
        latestParked = parked
      }
    }
    if (latestParked) return { tableName: parentTable, recordKey: latestParked.recordKey }
    return null
  }
  switch (tableName) {
    case 'workoutSets':
    case 'sessionJournals':
      return lookupParent('workouts', row.workoutId)
    case 'routineDays':
      if (typeof row.routineId === 'number' && row.routineId < CUSTOM_ID_BASE) return null
      return lookupParent('routines', row.routineId)
    case 'routineItems':
      if (typeof row.routineDayId === 'number' && row.routineDayId < CUSTOM_ID_BASE) return null
      return lookupParent('routineDays', row.routineDayId)
    case 'activeProgram':
      if (typeof row.routineId === 'number' && row.routineId < CUSTOM_ID_BASE) return null
      return lookupParent('routines', row.routineId)
    default:
      return null
  }
}

const applyParentFk = (
  tableName: string,
  row: Row,
  parentTable: string,
  parentId: unknown,
): void => {
  if (typeof parentId !== 'number') return
  if ((tableName === 'workoutSets' || tableName === 'sessionJournals') && parentTable === 'workouts') {
    row.workoutId = parentId
  } else if (tableName === 'routineDays' && parentTable === 'routines') {
    row.routineId = parentId
  } else if (tableName === 'routineItems' && parentTable === 'routineDays') {
    row.routineDayId = parentId
  } else if (tableName === 'activeProgram' && parentTable === 'routines') {
    row.routineId = parentId
  }
}

interface ReconcileNode {
  record: SyncCascadeRecord
  row?: Row
  parked?: SyncParkedLocal
  parkedKey?: string
  pendingKey?: string
  fromTable?: boolean
}

const reconcileCascade = async (
  h: ApplyHelpers,
  pendingMap: Map<string, SyncPullRetryState>,
): Promise<{ changed: boolean }> => {
  const nodes = new Map<string, ReconcileNode>()
  const insert = (node: ReconcileNode): void => {
    const id = cascadeIdOf(node.record.tableName, node.record.recordKey)
    const existing = nodes.get(id)
    if (!existing) {
      nodes.set(id, node)
      return
    }
    const cmp = compareSyncTimestamps(node.record.timestamp, existing.record.timestamp)
    const replace =
      cmp > 0 ||
      (cmp === 0 && node.record.deleted && !existing.record.deleted) ||
      (cmp === 0 && !node.record.deleted && existing.record.deleted)
    if (replace) nodes.set(id, node)
  }

  let changed = false
  const stateRows = (await tbl(h.tx, 'syncState').toArray()) as SyncStateRow[]
  const outboxRows = (await tbl(h.tx, 'syncOutbox').toArray()) as SyncOutboxRow[]
  const liveUpsertTs = new Map<string, string>()
  for (const entry of outboxRows) {
    if (entry.op !== 'upsert' || !isLiveOutboxStatus(entry.status)) continue
    liveUpsertTs.set(
      `${entry.tableName}\u0000${entry.recordKey}`,
      entry.clientUpdatedAt,
    )
  }

  const liveKeys = new Set<string>()
  for (const tableName of CASCADE_TABLES) {
    const tableRows = (await tbl(h.tx, tableName).toArray()) as Row[]
    for (const row of tableRows) {
      if (!shouldSyncRow(tableName, row)) continue
      const key = recordIdentity(tableName, row)
      if (!key) continue
      liveKeys.add(`${tableName}\u0000${key}`)
      const rowTs = typeof row.updatedAt === 'string' && row.updatedAt !== '' ? row.updatedAt : h.nowIso
      const outTs = liveUpsertTs.get(`${tableName}\u0000${key}`)
      const ts = outTs ? (maxIsoTimestamp(rowTs, outTs) ?? rowTs) : rowTs
      const parent = await localParentOfRow(h, tableName, row)
      insert({
        record: {
          tableName,
          recordKey: key,
          deleted: false,
          timestamp: ts,
          parent,
        },
        row,
        fromTable: true,
      })
    }
  }

  const stones = (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]
  for (const stone of stones) {
    if (!CASCADE_TABLES.has(stone.tableName)) continue
    const parent =
      stone.parentTable && stone.parentRecordKey
        ? { tableName: stone.parentTable, recordKey: stone.parentRecordKey }
        : null
    insert({
      record: {
        tableName: stone.tableName,
        recordKey: stone.recordKey,
        deleted: true,
        timestamp: stone.deletedAt,
        parent,
      },
    })
  }

  for (const state of stateRows) {
    const parked = state.parkedLocal
    if (!parked || !CASCADE_TABLES.has(parked.tableName)) continue
    if (liveKeys.has(`${parked.tableName}\u0000${parked.recordKey}`)) {
      // S11: una fila viva manda sobre la copia apartada con la misma clave.
      await tbl(h.tx, 'syncState').delete(state.key)
      changed = true
      continue
    }
    const parent =
      parked.parentTable && parked.parentRecordKey
        ? { tableName: parked.parentTable, recordKey: parked.parentRecordKey }
        : null
    insert({
      record: {
        tableName: parked.tableName,
        recordKey: parked.recordKey,
        deleted: false,
        timestamp: parked.updatedAt,
        parent,
      },
      parked,
      parkedKey: state.key,
    })
  }

  for (const [pendingKey, entry] of pendingMap) {
    if (entry.deleted || !CASCADE_TABLES.has(entry.tableName)) continue
    const wireParent = parentRelationOfChildData(entry.tableName, entry.data ?? {})
    const parent = wireParent
      ? { tableName: wireParent.parentTable, recordKey: wireParent.parentKey }
      : null
    const node: ReconcileNode = {
      record: {
        tableName: entry.tableName,
        recordKey: entry.recordKey,
        deleted: false,
        timestamp: entry.clientUpdatedAt ?? h.nowIso,
        parent,
      },
      pendingKey,
    }
    // F150 T4h (S10): una copia apartada es la versión local anterior; la fila
    // remota recordada (pendiente) trae la hora efectiva del servidor y manda.
    const id = cascadeIdOf(entry.tableName, entry.recordKey)
    const existing = nodes.get(id)
    if (!existing || existing.parkedKey) nodes.set(id, node)
    else insert(node)
  }

  const resolution = resolveSyncCascade([...nodes.values()].map((node) => node.record))
  const restoredRevivals = new Set<string>()

  const revivals = [...resolution.revivals].sort((a, b) => {
    const order = tableOrder(a.tableName) - tableOrder(b.tableName)
    if (order !== 0) return order
    return a.recordKey.localeCompare(b.recordKey)
  })

  for (const revival of revivals) {
    const id = cascadeIdOf(revival.tableName, revival.recordKey)
    const stone = (await tbl(h.tx, 'syncTombstones').get([
      revival.tableName,
      revival.recordKey,
    ])) as SyncTombstoneRow | undefined
    if (!stone || !stone.content) continue
    const node = nodes.get(id)
    const content = cloneData(stone.content)
    if (node?.record.parent) {
      const parentRow = await findLocalByRecordKey(
        h.tx,
        node.record.parent.tableName,
        node.record.parent.recordKey,
      )
      if (!parentRow) continue
      applyParentFk(revival.tableName, content, node.record.parent.tableName, parentRow.id)
    }
    if (revival.tableName === 'workouts') {
      // S11: los vínculos del entreno se resuelven por las identidades grabadas al
      // ocultarlo; nunca por números internos que pudieron reutilizarse.
      const routineKey =
        stone.routineKey ??
        (typeof content.routineLinkUid === 'string' ? content.routineLinkUid : undefined)
      const dayKey =
        stone.dayKey ??
        (typeof content.routineDayLinkUid === 'string' ? content.routineDayLinkUid : undefined)
      if (routineKey) {
        const routine = (await tbl(h.tx, 'routines')
          .where('uid')
          .equals(routineKey)
          .first()) as Row | undefined
        if (routine) {
          content.routineId = routine.id
          delete content.routineLinkUid
        } else {
          content.routineId = null
          content.routineLinkUid = routineKey
        }
        content.routineDayId = null
        delete content.routineSlug
        delete content.dayIndex
        if (dayKey) {
          const day = (await tbl(h.tx, 'routineDays')
            .where('uid')
            .equals(dayKey)
            .first()) as Row | undefined
          if (day && (typeof content.routineId !== 'number' || day.routineId === content.routineId)) {
            content.routineDayId = day.id
            delete content.routineDayLinkUid
          } else {
            content.routineDayLinkUid = dayKey
          }
        } else {
          delete content.routineDayLinkUid
        }
      }
    }
    let restoredId: number | undefined
    if (revival.tableName === 'activeProgram') {
      content.id = 1
      restoredId = 1
    } else if (
      typeof content.id === 'number' &&
      !(await tbl(h.tx, revival.tableName).get(content.id))
    ) {
      restoredId = content.id
    } else {
      restoredId = await nextId(h, revival.tableName)
      content.id = restoredId
    }
    content.updatedAt = revival.timestamp
    if (
      (revival.tableName === 'workoutSets' || revival.tableName === 'routineItems') &&
      typeof content.exerciseId === 'number'
    ) {
      h.affectedExercises.add(content.exerciseId)
    }
    await tbl(h.tx, revival.tableName).put(content)
    await tbl(h.tx, 'syncTombstones').delete([revival.tableName, revival.recordKey])
    await tbl(h.tx, 'syncState').delete(parkedLocalKey(revival.tableName, revival.recordKey))
    if (typeof stone.uid === 'string' || typeof content.uid === 'string') {
      await enqueueRevivalUpsert(
        h,
        revival.tableName,
        revival.recordKey,
        typeof content.uid === 'string' ? content.uid : stone.uid,
        revival.timestamp,
      )
    } else {
      await enqueueRevivalUpsert(h, revival.tableName, revival.recordKey, undefined, revival.timestamp)
    }
    await markRemoteOrigin(h, revival.tableName, revival.recordKey, revival.timestamp)
    if (revival.tableName === 'routines' || revival.tableName === 'routineDays') {
      const detached = await detachedListForParent(
        h,
        revival.tableName,
        revival.recordKey,
        stone.detachedWorkouts,
      )
      if (detached.length > 0) {
        await reattachDetachedWorkouts(h, revival.tableName, revival.recordKey, detached)
      }
    }
    restoredRevivals.add(id)
    changed = true
  }

  const aliveLocal = new Map<string, boolean>()
  const isAliveLocal = (id: string): boolean => {
    const cached = aliveLocal.get(id)
    if (cached !== undefined) return cached
    const node = nodes.get(id)
    let alive = false
    if (node) {
      if (!node.record.deleted) alive = true
      else if (restoredRevivals.has(id)) alive = true
    }
    aliveLocal.set(id, alive)
    return alive
  }
  const effectivelyVisible = (id: string): boolean => {
    let current: string | undefined = id
    const seen = new Set<string>()
    while (current) {
      if (seen.has(current)) return false
      seen.add(current)
      if (!isAliveLocal(current)) return false
      const node = nodes.get(current)
      if (!node) return false
      const parent = node.record.parent
      if (!parent) return true
      const parentId = cascadeIdOf(parent.tableName, parent.recordKey)
      if (!nodes.has(parentId)) return false
      current = parentId
    }
    return true
  }

  const parkedOrder = [...nodes.entries()]
    .filter(([, node]) => node.parkedKey)
    .sort((a, b) => {
      const order = tableOrder(a[1].record.tableName) - tableOrder(b[1].record.tableName)
      if (order !== 0) return order
      return a[1].record.recordKey.localeCompare(b[1].record.recordKey)
    })
  for (const [id, node] of parkedOrder) {
    if (node.parkedKey && effectivelyVisible(id)) {
      const parked = node.parked
      if (!parked) continue
      const parent = node.record.parent
      let parentRow: Row | undefined
      if (parent) {
        parentRow = await findLocalByRecordKey(h.tx, parent.tableName, parent.recordKey)
        if (!parentRow) continue
      }
      const row = cloneData(parked.row)
      if (parent && parentRow) applyParentFk(parked.tableName, row, parent.tableName, parentRow.id)
      if (parked.tableName === 'activeProgram') {
        row.id = 1
      } else if (
        !(typeof row.id === 'number' && !(await tbl(h.tx, parked.tableName).get(row.id)))
      ) {
        row.id = await nextId(h, parked.tableName)
      }
      row.updatedAt = parked.updatedAt
      if (parked.tableName === 'workoutSets' && typeof row.exerciseId === 'number') {
        h.affectedExercises.add(row.exerciseId)
      }
      await tbl(h.tx, parked.tableName).put(row)
      await tbl(h.tx, 'syncState').delete(parkedLocalKey(parked.tableName, parked.recordKey))
      changed = true
    }
  }

  for (const [id, node] of nodes) {
    if (effectivelyVisible(id)) continue
    const current = await findLocalByRecordKey(h.tx, node.record.tableName, node.record.recordKey)
    if (!current) continue
    const existingParked = (await tbl(h.tx, 'syncState').get(
      parkedLocalKey(node.record.tableName, node.record.recordKey),
    )) as SyncStateRow | undefined
    if (
      existingParked?.parkedLocal &&
      compareSyncTimestamps(existingParked.parkedLocal.updatedAt, node.record.timestamp) >= 0
    ) {
      await deleteLocalRow(h.tx, node.record.tableName, current, node.record.recordKey)
      continue
    }
    if (
      node.record.tableName === 'workoutSets' &&
      typeof current.exerciseId === 'number'
    ) {
      h.affectedExercises.add(current.exerciseId)
    }
    const parkedRow = cloneData(current)
    await deleteLocalRow(h.tx, node.record.tableName, current, node.record.recordKey)
    const parked: SyncParkedLocal = {
      tableName: node.record.tableName,
      recordKey: node.record.recordKey,
      ...(typeof current.uid === 'string' ? { uid: current.uid } : {}),
      updatedAt:
        typeof current.updatedAt === 'string' ? current.updatedAt : node.record.timestamp,
      row: parkedRow,
      ...(node.record.parent
        ? {
            parentTable: node.record.parent.tableName,
            parentRecordKey: node.record.parent.recordKey,
          }
        : {}),
    }
    await tbl(h.tx, 'syncState').put({
      key: parkedLocalKey(node.record.tableName, node.record.recordKey),
      parkedLocal: parked,
    } as SyncStateRow)
    changed = true
  }

  // S10 regla 7 / S11: desvincular entrenos de rutina/día borrado se deduce por
  // las identidades grabadas al ocultar el padre (nunca por ids reutilizados).
  const allStones = (await tbl(h.tx, 'syncTombstones').toArray()) as SyncTombstoneRow[]
  const liveRoutineIds = new Set<number>()
  for (const row of (await tbl(h.tx, 'routines').toArray()) as Row[]) {
    if (typeof row.id === 'number') liveRoutineIds.add(row.id)
  }
  const liveDayIds = new Set<number>()
  for (const row of (await tbl(h.tx, 'routineDays').toArray()) as Row[]) {
    if (typeof row.id === 'number') liveDayIds.add(row.id)
  }
  const detachWorkoutFromRoutine = async (
    workout: Row,
    routineKey: string,
    dayKey: string | undefined,
  ): Promise<boolean> => {
    const next: Row = { ...workout }
    let dirty = false
    const currentLink =
      typeof workout.routineLinkUid === 'string' && workout.routineLinkUid !== ''
        ? workout.routineLinkUid
        : undefined
    const currentDayLink =
      typeof workout.routineDayLinkUid === 'string' && workout.routineDayLinkUid !== ''
        ? workout.routineDayLinkUid
        : undefined
    if (currentLink && currentLink !== routineKey) return false
    if (workout.routineId !== null && workout.routineId !== undefined) {
      if (typeof workout.routineId === 'number' && liveRoutineIds.has(workout.routineId)) {
        // El número ya es de una rutina viva distinta: este entreno no es de la muerta.
        if (!currentLink) return false
      } else {
        next.routineId = null
        dirty = true
      }
    }
    if (dayKey && currentDayLink && currentDayLink !== dayKey) return false
    if (
      workout.routineDayId !== null &&
      workout.routineDayId !== undefined &&
      dayKey
    ) {
      if (typeof workout.routineDayId !== 'number' || !liveDayIds.has(workout.routineDayId)) {
        next.routineDayId = null
        dirty = true
      }
    }
    if (!dirty && currentLink === routineKey) {
      // Ya estaba desvinculado por esta rutina; asegurar el vínculo recordado.
      if (next.routineLinkUid !== routineKey) {
        next.routineLinkUid = routineKey
        dirty = true
      }
      if (dayKey && next.routineDayLinkUid !== dayKey) {
        next.routineDayLinkUid = dayKey
        dirty = true
      }
      if (dirty) {
        delete next.routineSlug
        delete next.dayIndex
        await tbl(h.tx, 'workouts').put(next)
        changed = true
      }
      return false
    }
    if (!dirty) return false
    next.routineId = null
    next.routineDayId = null
    delete next.routineSlug
    delete next.dayIndex
    next.routineLinkUid = routineKey
    if (dayKey) next.routineDayLinkUid = dayKey
    await tbl(h.tx, 'workouts').put(next)
    changed = true
    return true
  }
  const detachWorkoutFromDay = async (workout: Row, dayKey: string): Promise<void> => {
    const next: Row = { ...workout }
    const currentDayLink =
      typeof workout.routineDayLinkUid === 'string' && workout.routineDayLinkUid !== ''
        ? workout.routineDayLinkUid
        : undefined
    if (currentDayLink && currentDayLink !== dayKey) return
    const pointsLive =
      typeof workout.routineDayId === 'number' && liveDayIds.has(workout.routineDayId)
    if (pointsLive && !currentDayLink) return
    if (workout.routineDayId === null || workout.routineDayId === undefined) {
      if (workout.routineDayLinkUid === dayKey) return
      next.routineDayLinkUid = dayKey
      await tbl(h.tx, 'workouts').put(next)
      changed = true
      return
    }
    next.routineDayId = null
    delete next.dayIndex
    next.routineDayLinkUid = dayKey
    await tbl(h.tx, 'workouts').put(next)
    changed = true
  }
  for (const stone of allStones) {
    if (stone.tableName !== 'routines' && stone.tableName !== 'routineDays') continue
    const recorded = stone.detachedWorkouts ?? []
    for (const item of recorded) {
      const workout = await findLocalByRecordKey(h.tx, 'workouts', item.recordKey)
      if (!workout) continue
      if (stone.tableName === 'routines') {
        await detachWorkoutFromRoutine(workout, stone.recordKey, item.dayKey)
      } else {
        await detachWorkoutFromDay(workout, stone.recordKey)
      }
    }
    // Compatibilidad con estados previos sin lista grabada: solo si su número no
    // está ocupado por una fila viva (una viva manda).
    if (recorded.length === 0 && typeof stone.localId === 'number') {
      const occupied =
        stone.tableName === 'routines'
          ? liveRoutineIds.has(stone.localId)
          : liveDayIds.has(stone.localId)
      if (occupied) continue
      const localWorkouts = (await tbl(h.tx, 'workouts').toArray()) as Row[]
      for (const workout of localWorkouts) {
        if (!shouldSyncRow('workouts', workout)) continue
        if (stone.tableName === 'routines') {
          if (workout.routineId === stone.localId) {
            await detachWorkoutFromRoutine(workout, stone.recordKey, undefined)
          }
        } else if (workout.routineDayId === stone.localId) {
          const routineId = workout.routineId
          if (typeof routineId === 'number' && liveRoutineIds.has(routineId)) {
            // El día muerto no puede ser el día de una rutina viva con ese id.
          }
          await detachWorkoutFromDay(workout, stone.recordKey)
        }
      }
    }
  }

  const detachedStates = (await tbl(h.tx, 'syncState').toArray()) as SyncStateRow[]
  for (const state of detachedStates) {
    if (!state.key.startsWith('detached:') || !state.detachedWorkouts) continue
    const rest = state.key.slice('detached:'.length)
    const sep = rest.indexOf(':')
    if (sep < 0) continue
    const tableName = decodeURIComponent(rest.slice(0, sep))
    const recordKey = decodeURIComponent(rest.slice(sep + 1))
    const parent = await findLocalByRecordKey(h.tx, tableName, recordKey)
    if (!parent) continue
    const attached = await reattachDetachedWorkouts(
      h,
      tableName,
      recordKey,
      state.detachedWorkouts,
    )
    if (attached) await tbl(h.tx, 'syncState').delete(state.key)
    changed = true
  }
  // S11: un entreno desvinculado de una rutina/día que ya está vivo se reengancha
  // por la identidad grabada (estado `detachedWorkout:<clave>`).
  for (const state of detachedStates) {
    if (!state.key.startsWith('detachedWorkout:') || !state.detachedWorkout) continue
    const workoutKey = decodeURIComponent(state.key.slice('detachedWorkout:'.length))
    const link = state.detachedWorkout
    const entry = { recordKey: workoutKey, ...(link.dayKey ? { dayKey: link.dayKey } : {}) }
    if (link.routineKey) {
      const routine = await findLocalByRecordKey(h.tx, 'routines', link.routineKey)
      if (!routine) {
        if (!link.dayKey) continue
        const day = await findLocalByRecordKey(h.tx, 'routineDays', link.dayKey)
        if (!day) continue
        const attached = await reattachDetachedWorkouts(h, 'routineDays', link.dayKey, [entry])
        if (attached) await tbl(h.tx, 'syncState').delete(state.key)
        changed = true
        continue
      }
      const attached = await reattachDetachedWorkouts(h, 'routines', link.routineKey, [entry])
      if (attached) await tbl(h.tx, 'syncState').delete(state.key)
      changed = true
    } else if (link.dayKey) {
      const day = await findLocalByRecordKey(h.tx, 'routineDays', link.dayKey)
      if (!day) continue
      const attached = await reattachDetachedWorkouts(h, 'routineDays', link.dayKey, [entry])
      if (attached) await tbl(h.tx, 'syncState').delete(state.key)
      changed = true
    }
  }

  return { changed }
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
  const conflict = decideSyncPullConflict(liveLocal, remoteState)
  const counterMapKey =
    tableName === 'meta' && !row.deleted && isAchievementCounterMapKey(recordKey)
      ? recordKey
      : null
  if (conflict === 'keep_local') {
    // S13: en las claves-mapa de logros el conflicto se une por id: se conserva el
    // valor local en los ids comunes y se agregan los ids que otro teléfono añadió.
    if (counterMapKey) {
      const localRow = await findLocalByRecordKey(tx, 'meta', recordKey)
      if (localRow) {
        const merged = mergeAchievementCounterObject(
          counterMapKey,
          localRow.value,
          row.data.value,
          'local',
        )
        if (merged !== undefined) {
          const mergedString = JSON.stringify(merged)
          const canonicalLocal = JSON.stringify(
            mergeAchievementCounterObject(counterMapKey, localRow.value, localRow.value, 'local'),
          )
          if (mergedString !== canonicalLocal) {
            await tbl(tx, 'meta').put({ ...localRow, value: mergedString })
          }
        }
      }
    }
    return { kind: 'kept' }
  }

  let mergedCounterValue: string | undefined
  if (counterMapKey) {
    const localRow = await findLocalByRecordKey(tx, 'meta', recordKey)
    if (localRow) {
      const merged = mergeAchievementCounterObject(
        counterMapKey,
        localRow.value,
        row.data.value,
        'remote',
      )
      if (merged !== undefined) mergedCounterValue = JSON.stringify(merged)
    }
  }

  if (row.deleted) {
    const existing = await findLocalByRecordKey(tx, tableName, recordKey)
    const deletedAt = row.deletedAt ?? row.clientUpdatedAt
    await applyOwnDelete(h, tableName, recordKey, existing, row.data, deletedAt)
    await tbl(tx, 'syncState').delete(parkedLocalKey(tableName, recordKey))
    await noteServerTime(h, tableName, recordKey, deletedAt)
    h.pending?.delete(pendingKeyOf(tableName, recordKey))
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
    if (!parentAlive) {
      const parentHidden = await tbl(tx, 'syncState').get(
        parkedLocalKey(parentRel.parentTable, parentRel.parentKey),
      )
      const parentTombstone = await tbl(tx, 'syncTombstones').get([
        parentRel.parentTable,
        parentRel.parentKey,
      ])
      const parentPending =
        h.pending?.has(pendingKeyOf(parentRel.parentTable, parentRel.parentKey)) ??
        Boolean(
          await tbl(tx, 'syncState').get(
            pendingKeyOf(parentRel.parentTable, parentRel.parentKey),
          ),
        )
      if (parentTombstone || parentHidden || parentPending) {
        await adoptServerTimeForHidden(h, tableName, recordKey, row.clientUpdatedAt)
        return { kind: 'pending', reason: 'parent_deleted' }
      }
      return { kind: 'blocked', reason: 'missing_parent' }
    }
  }
  const preparedResult = await prepareUpsert(h, row)
  if (!preparedResult.ok) {
    if (preparedResult.reason === 'parent_deleted') {
      await adoptServerTimeForHidden(h, tableName, recordKey, row.clientUpdatedAt)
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
    await noteServerTime(h, tableName, recordKey, row.clientUpdatedAt)
    return { kind: 'applied' }
  }

  if (tableName === 'activeProgram') {
    const programRows = (await tbl(tx, 'activeProgram').toArray()) as Row[]
    for (const existingRow of programRows) {
      if (existingRow.id !== 1) await tbl(tx, 'activeProgram').delete(existingRow.id)
    }
    await tbl(tx, 'activeProgram').put({ ...data, id: 1 })
    await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
    await tbl(tx, 'syncState').delete(parkedLocalKey(tableName, recordKey))
    await supersedeOutbox(h, tableName, recordKey)
    await noteServerTime(h, tableName, recordKey, row.clientUpdatedAt)
    return { kind: 'applied' }
  }

  if (tableName === 'meta') {
    const metaData =
      mergedCounterValue !== undefined ? { ...data, value: mergedCounterValue } : data
    await tbl(tx, 'meta').put({ ...metaData, key: recordKey })
    await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
    await supersedeOutbox(h, tableName, recordKey)
    await noteServerTime(h, tableName, recordKey, row.clientUpdatedAt)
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
    await noteServerTime(h, tableName, recordKey, row.clientUpdatedAt)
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
  if (
    (tableName === 'routines' || tableName === 'routineDays') &&
    oldTombstone?.detachedWorkouts &&
    oldTombstone.detachedWorkouts.length > 0
  ) {
    await tbl(tx, 'syncState').put({
      key: detachedKeyOf(tableName, recordKey),
      detachedWorkouts: oldTombstone.detachedWorkouts,
    } as SyncStateRow)
  }
  await tbl(tx, 'syncTombstones').delete([tableName, recordKey])
  await tbl(tx, 'syncState').delete(parkedLocalKey(tableName, recordKey))
  await supersedeOutbox(h, tableName, recordKey)
  if (tableName === 'routines' || tableName === 'routineDays') {
    const detached = await detachedListForParent(
      h,
      tableName,
      recordKey,
      oldTombstone?.detachedWorkouts,
    )
    if (detached.length > 0) {
      const attached = await reattachDetachedWorkouts(h, tableName, recordKey, detached)
      if (attached) {
        await tbl(tx, 'syncState').delete(detachedKeyOf(tableName, recordKey))
      }
    }
  }
  const savedUpdatedAt =
    typeof next.updatedAt === 'string' ? next.updatedAt : row.clientUpdatedAt
  await markRemoteOrigin(h, tableName, recordKey, savedUpdatedAt)
  await noteServerTime(h, tableName, recordKey, row.clientUpdatedAt)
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
      helpers.pending = pending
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
        } else if (outcome.kind === 'pending') {
          retries.delete(key)
          const pKey = pendingKeyOf(normalized.tableName, normalized.recordKey)
          const existingPending = pending.get(pKey)
          pending.set(
            pKey,
            retryFromNormalized(
              normalized,
              'blocked',
              outcome.reason,
              existingPending?.firstSeenAt ?? retry.firstSeenAt,
              nowIso,
            ),
          )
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

      await reconcileCascade(helpers, pending)
      const processPendingEntries = async (): Promise<void> => {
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

      }
      await processPendingEntries()
      await reconcileCascade(helpers, pending)
      await processPendingEntries()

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

const isBootstrappedState = (state: SyncStateRow | undefined): boolean => {
  const b = state?.bootstrap
  return Boolean(b) && b !== false && b !== null && b !== 0 && b !== 'false' && b !== 'pending'
}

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
  // F150 U7 (S11): una base de cuenta que nunca sincronizó retiene la creación de
  // bases/activaciones de logros mientras dura su primera descarga. La espera se
  // suelta al terminar (aunque venga vacía) o ante cualquier error, y tiene tope.
  try {
    if ((await readInitialPullHold(db)) === null) {
      const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
      const cursors = await db.table('syncCursors').count()
      if (!state?.lastSyncAt && cursors === 0 && !isBootstrappedState(state)) {
        await startInitialPullHold(db, new Date(ctx.tick()).toISOString())
      }
    }
  } catch {
    // Estado ilegible: los logros siguen sin espera.
  }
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

  try {
    const hold = await readInitialPullHold(db)
    if (hold?.pending) {
      const reason =
        outcome.status === 'done'
          ? 'downloaded'
          : outcome.status === 'offline' || outcome.status === 'retry' || outcome.status === 'needs_reauth'
            ? 'pull_error'
            : 'deferred'
      await releaseInitialPullHold(db, reason, new Date(ctx.tick()).toISOString())
    }
  } catch {
    // El tope de tiempo de la espera también la suelta.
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
