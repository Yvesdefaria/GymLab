// F150 U4: motor de subida de la outbox local por lotes padre->hijo contra el RPC
// sync_push. Sin pull, sin disparadores ni UI: lo invocan el puerto del reset y las
// pruebas/integraciones; los guards (interruptor, cuenta, entreno activo, solo
// lectura, reset/restauracion, sesion valida) se revisan antes de tocar la cola.
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { isSyncedMetaKey } from '@/domain/metaKeys'
import { identityKindOf, recordIdentity } from '@/domain/recordIdentity'
import {
  SYNC_CAPTURE_TABLES,
  detachedWorkoutKey,
  parkedLocalKey,
  SYNC_PUSH_MAX_BYTES,
  SYNC_PUSH_MAX_ROWS,
  SYNC_PUSH_ORDER,
  SYNC_SERVER_MAX_DATA_BYTES,
  SyncPushTransportError,
  buildSyncTombstoneData,
  buildSyncWireData,
  isLiveOutboxStatus,
  isPushOutboxEligible,
  newSyncSendId,
  resolveSyncWireTimestamps,
  serverJsonbByteLength,
  shouldSyncRow,
  syncRetryFailure,
  type SyncOutboxRow,
  type SyncStateRow,
  type SyncPushCycleResult,
  type SyncPushCycleStatus,
  type SyncPushDeferredReason,
  type SyncPushRow,
  type SyncPushTransport,
  type SyncTombstoneRow,
  type SyncWireLookup,
  type SyncWireReference,
} from '@/domain/sync'
import type { SyncEngineBaseDeps } from './runtime'
import { syncOptionalTimestampsEqual } from '@/domain/syncTimestamps'
import { countLiveOutbox, markPullResetTables, startSyncCycle, stateTable } from './runtime'
import { incrementBootstrapAckInTx } from '@/data/legacyLink/firstUpload'
import { normalizeSyncTransportError } from './transportError'

export interface PushEngineDeps extends SyncEngineBaseDeps {
  // Puerto de transporte; por defecto el adaptador Supabase (carga diferida).
  transport?: SyncPushTransport
  jitterMs?: () => number
  onConflict?: (info: { tableName: string; recordKey: string; clientUpdatedAt: string }) => void
}

export interface PushEngine {
  push(): Promise<SyncPushCycleResult>
}

type Row = Record<string, unknown>

interface OutboxSnapshot {
  seq?: number
  tableName: string
  recordKey: string
  uid?: string
  op: 'upsert' | 'delete'
  clientUpdatedAt: string
  deletedAt?: string
  status: SyncOutboxRow['status']
  attempts: number
  nextAttemptAt?: string
  lastError?: string
  lastAckedAt?: string
  version?: number
  sendId?: string
  createdAt: string
}

interface Candidate {
  key: string
  snapshot: OutboxSnapshot
  wire: SyncPushRow
  references: SyncWireReference[]
  done: boolean
}

interface Outcome {
  status: SyncPushCycleStatus
  reason?: SyncPushDeferredReason
  errorCode?: string
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const keyOf = (tableName: string, recordKey: string): string => tableName + '\u0000' + recordKey
const tableOrder = new Map<string, number>(SYNC_PUSH_ORDER.map((table, index) => [table, index]))
const defaultTransport: SyncPushTransport = {
  async push(rows, options) {
    const { pushSyncRowsWithAuthRepo } = await import('./supabaseTransport')
    return pushSyncRowsWithAuthRepo(rows, options)
  },
}

const asOutbox = (value: unknown): SyncOutboxRow | undefined =>
  value && typeof value === 'object' ? (value as SyncOutboxRow) : undefined

const snapshotOf = (entry: SyncOutboxRow): OutboxSnapshot => ({
  seq: entry.seq,
  tableName: entry.tableName,
  recordKey: entry.recordKey,
  uid: entry.uid,
  op: entry.op,
  clientUpdatedAt: entry.clientUpdatedAt,
  deletedAt: entry.deletedAt,
  status: entry.status,
  attempts: entry.attempts,
  nextAttemptAt: entry.nextAttemptAt,
  lastError: entry.lastError,
  lastAckedAt: entry.lastAckedAt,
  version: entry.version,
  sendId: entry.sendId,
  createdAt: entry.createdAt,
})

const sameOutboxSnapshot = (snapshot: OutboxSnapshot, current: SyncOutboxRow): boolean =>
  snapshot.seq === current.seq &&
  snapshot.tableName === current.tableName &&
  snapshot.recordKey === current.recordKey &&
  (snapshot.uid ?? null) === (current.uid ?? null) &&
  snapshot.op === current.op &&
  syncOptionalTimestampsEqual(snapshot.clientUpdatedAt, current.clientUpdatedAt) &&
  syncOptionalTimestampsEqual(snapshot.deletedAt, current.deletedAt) &&
  snapshot.status === current.status &&
  snapshot.attempts === current.attempts &&
  (snapshot.nextAttemptAt ?? null) === (current.nextAttemptAt ?? null) &&
  (snapshot.lastError ?? null) === (current.lastError ?? null) &&
  (snapshot.lastAckedAt ?? null) === (current.lastAckedAt ?? null) &&
  (snapshot.version ?? 0) === (current.version ?? 0) &&
  (snapshot.sendId ?? null) === (current.sendId ?? null) &&
  snapshot.createdAt === current.createdAt

const outboxTable = (db: GymLabDB) => db.table('syncOutbox')
const tombstoneTable = (db: GymLabDB) => db.table('syncTombstones')

const readOutboxEntry = async (
  db: GymLabDB,
  snapshot: Pick<OutboxSnapshot, 'seq' | 'tableName' | 'recordKey'>,
): Promise<SyncOutboxRow | undefined> => {
  if (snapshot.seq !== undefined) {
    const bySeq = asOutbox(await outboxTable(db).get(snapshot.seq))
    if (bySeq) return bySeq
  }
  return asOutbox(
    await outboxTable(db)
      .where('[tableName+recordKey]')
      .equals([snapshot.tableName, snapshot.recordKey])
      .first(),
  )
}

interface LocalRowLookup {
  row: Row
  parked?: SyncStateRow['parkedLocal']
}

const getLocalRowByRecordKey = async (
  db: GymLabDB,
  table: string,
  recordKey: string,
): Promise<LocalRowLookup | undefined> => {
  const kind = identityKindOf(table)
  const dexieTable = db.table(table)
  let row: unknown
  switch (kind) {
    case 'uid':
      row = await dexieTable.where('uid').equals(recordKey).first()
      break
    case 'local_date':
      row = await dexieTable.where('localDate').equals(recordKey).first()
      break
    case 'singleton':
      row = await dexieTable.get(1)
      break
    case 'exercise_note': {
      const match = /^ex:(\d{1,9})$/.exec(recordKey)
      if (!match) return undefined
      row = await dexieTable.get(Number(match[1]))
      break
    }
    case 'meta_key':
      row = await dexieTable.get(recordKey)
      break
    case 'claim_key':
      row = await dexieTable.where('claimKey').equals(recordKey).first()
      break
    case 'supplement':
      if (recordKey.startsWith('seed:')) {
        const rows = (await dexieTable.toArray()) as Row[]
        row = rows.find((candidate) => recordIdentity('supplements', candidate) === recordKey)
      } else {
        row = await dexieTable.where('uid').equals(recordKey).first()
      }
      break
    default:
      return undefined
  }
  // S11: una fila viva manda sobre cualquier copia apartada con la misma clave.
  if (row && typeof row === 'object') return { row: row as Row }
  const parked = (await db.table('syncState').get(parkedLocalKey(table, recordKey))) as
    | SyncStateRow
    | undefined
  if (parked?.parkedLocal?.row) {
    return { row: parked.parkedLocal.row, parked: parked.parkedLocal }
  }
  return undefined
}

const loadLookup = async (db: GymLabDB, candidates: SyncOutboxRow[]): Promise<SyncWireLookup> => {
  const tables = new Set<string>()
  for (const entry of candidates) {
    switch (entry.tableName) {
      case 'workoutSets':
        tables.add('workouts')
        tables.add('exercises')
        break
      case 'sessionJournals':
        tables.add('workouts')
        break
      case 'routineItems':
        tables.add('routineDays')
        tables.add('routines')
        tables.add('exercises')
        break
      case 'routineDays':
        tables.add('routines')
        break
      case 'workouts':
      case 'activeProgram':
        tables.add('routines')
        tables.add('routineDays')
        break
      case 'exerciseNotes':
        tables.add('exercises')
        break
      case 'mealEntries':
        tables.add('foods')
        break
      default:
        break
    }
  }
  const loaded = new Map<string, Row[]>()
  await Promise.all(
    [...tables].map(async (table) => {
      // S11: los números internos solo resuelven filas vivas; las copias
      // apartadas (tombstones/parked) nunca entran en estos mapas.
      loaded.set(table, (await db.table(table).toArray()) as Row[])
    }),
  )
  const mapById = (table: string): Map<number, Row> => {
    const map = new Map<number, Row>()
    for (const row of loaded.get(table) ?? []) {
      if (typeof row.id === 'number') map.set(row.id, row)
    }
    return map
  }
  const exercises = mapById('exercises')
  const workouts = mapById('workouts')
  const routines = mapById('routines')
  const routineDays = mapById('routineDays')
  const routineDaysByKey = new Map<string, Row>()
  for (const row of loaded.get('routineDays') ?? []) {
    if (typeof row.uid === 'string' && row.uid !== '') routineDaysByKey.set(row.uid, row)
  }
  const foods = mapById('foods')
  const foodsByKey = new Map<string, Row>()
  for (const row of loaded.get('foods') ?? []) {
    if (typeof row.foodKey === 'string' && row.foodKey !== '') foodsByKey.set(row.foodKey, row)
  }
  return {
    exercise: (id) => {
      const row = exercises.get(id)
      if (!row) return undefined
      return {
        slug: typeof row.slug === 'string' && row.slug !== '' ? row.slug : undefined,
      }
    },
    workout: (id) => {
      const row = workouts.get(id)
      if (!row) return undefined
      return { uid: typeof row.uid === 'string' ? row.uid : undefined }
    },
    routine: (id) => {
      const row = routines.get(id)
      if (!row) return undefined
      return {
        id: typeof row.id === 'number' ? row.id : undefined,
        uid: typeof row.uid === 'string' ? row.uid : undefined,
        slug: typeof row.slug === 'string' ? row.slug : undefined,
        isCustom: row.isCustom === true,
      }
    },
    routineDay: (id) => {
      const row = routineDays.get(id)
      if (!row) return undefined
      return {
        id: typeof row.id === 'number' ? row.id : undefined,
        uid: typeof row.uid === 'string' ? row.uid : undefined,
        dayIndex: typeof row.dayIndex === 'number' ? row.dayIndex : undefined,
        routineId: typeof row.routineId === 'number' ? row.routineId : undefined,
      }
    },
    routineDayByKey: (uid) => {
      const row = routineDaysByKey.get(uid)
      if (!row) return undefined
      return {
        id: typeof row.id === 'number' ? row.id : undefined,
        uid: typeof row.uid === 'string' ? row.uid : undefined,
        dayIndex: typeof row.dayIndex === 'number' ? row.dayIndex : undefined,
        routineId: typeof row.routineId === 'number' ? row.routineId : undefined,
      }
    },
    food: (id) => {
      const row = foods.get(id)
      if (!row) return undefined
      return { uid: typeof row.uid === 'string' ? row.uid : undefined }
    },
    foodByKey: (foodKey) => {
      const row = foodsByKey.get(foodKey)
      if (!row) return undefined
      return { uid: typeof row.uid === 'string' ? row.uid : undefined }
    },
  }
}

const validWireUid = (value: unknown): string | undefined =>
  typeof value === 'string' && UUID_RE.test(value) ? value : undefined

const ensureSendIdForEntry = async (
  db: GymLabDB,
  entry: SyncOutboxRow,
): Promise<SyncOutboxRow | undefined> => {
  if (typeof entry.sendId === 'string' && entry.sendId !== '') return entry
  return db.transaction('rw', outboxTable(db), async () => {
    const current = await readOutboxEntry(db, entry)
    if (!current) return undefined
    if (typeof current.sendId === 'string' && current.sendId !== '') return current
    if (!sameOutboxSnapshot(snapshotOf(entry), current)) return undefined
    const updated: SyncOutboxRow = { ...current, sendId: newSyncSendId() }
    await outboxTable(db).put(updated)
    return updated
  })
}

const buildCandidate = async (
  db: GymLabDB,
  snapshot: OutboxSnapshot,
  deviceId: string,
  lookup: SyncWireLookup,
): Promise<{ kind: 'ok'; candidate: Candidate } | { kind: 'failed'; reason: string } | { kind: 'skipped' }> => {
  const table = snapshot.tableName
  if (!(SYNC_CAPTURE_TABLES as readonly string[]).includes(table)) {
    return { kind: 'failed', reason: 'invalid_table' }
  }
  if (identityKindOf(table) === undefined) return { kind: 'failed', reason: 'invalid_table' }
  if (table === 'meta' && !isSyncedMetaKey(snapshot.recordKey)) {
    return { kind: 'failed', reason: 'invalid_key' }
  }
  const timestamps = resolveSyncWireTimestamps(snapshot)
  if (!timestamps) return { kind: 'failed', reason: 'invalid_fields' }
  const sendId = typeof snapshot.sendId === 'string' && snapshot.sendId !== '' ? snapshot.sendId : undefined
  if (!sendId) return { kind: 'failed', reason: 'invalid_fields' }
  const kind = identityKindOf(table)

  if (snapshot.op === 'delete') {
    const tombstone = (await tombstoneTable(db).get([table, snapshot.recordKey])) as
      | SyncTombstoneRow
      | undefined
    const current = await readOutboxEntry(db, snapshot)
    if (!current || !sameOutboxSnapshot(snapshot, current)) return { kind: 'skipped' }
    const data = buildSyncTombstoneData(table, snapshot.recordKey, tombstone?.data)
    if (serverJsonbByteLength(data) > SYNC_SERVER_MAX_DATA_BYTES) {
      return { kind: 'failed', reason: 'invalid_data' }
    }
    let rowUid: string | undefined
    if (kind === 'uid') {
      rowUid =
        validWireUid(snapshot.uid) ??
        validWireUid(tombstone?.uid) ??
        validWireUid(snapshot.recordKey)
      if (!rowUid) return { kind: 'failed', reason: 'unresolved_reference' }
    } else if (table !== 'profile') {
      rowUid = validWireUid(snapshot.uid) ?? validWireUid(tombstone?.uid)
    }
    const wire: SyncPushRow = {
      table,
      record_key: snapshot.recordKey,
      ...(rowUid ? { uid: rowUid } : {}),
      data,
      deleted: true,
      client_updated_at: timestamps.clientUpdatedAt,
      deleted_at: timestamps.deletedAt ?? timestamps.clientUpdatedAt,
      device: deviceId,
      send_id: sendId,
    }
    return {
      kind: 'ok',
      candidate: { key: keyOf(table, snapshot.recordKey), snapshot, wire, references: [], done: false },
    }
  }

  if (table === 'meta' && !isSyncedMetaKey(snapshot.recordKey)) {
    return { kind: 'failed', reason: 'invalid_key' }
  }
  const local = await getLocalRowByRecordKey(db, table, snapshot.recordKey)
  const current = await readOutboxEntry(db, snapshot)
  if (!current || !sameOutboxSnapshot(snapshot, current)) return { kind: 'skipped' }
  if (!local) return { kind: 'failed', reason: 'missing_row' }
  const row = local.row
  if (!shouldSyncRow(table, row)) return { kind: 'failed', reason: 'non_syncable' }
  const built = buildSyncWireData(
    table,
    row,
    lookup,
    local.parked
      ? { parentTable: local.parked.parentTable, parentRecordKey: local.parked.parentRecordKey }
      : undefined,
  )
  if (!built.ok) return { kind: 'failed', reason: built.reason }
  if (table === 'workouts') {
    const detachedState = (await db.table('syncState').get(
      detachedWorkoutKey(snapshot.recordKey),
    )) as SyncStateRow | undefined
    const link = detachedState?.detachedWorkout
    if (link) {
      if (typeof built.data.routineUid !== 'string' && link.routineKey) {
        built.data.routineUid = link.routineKey
      }
      if (typeof built.data.routineDayUid !== 'string' && link.dayKey) {
        // S11: con la rutina viva, el vínculo a un día muerto no se sube (se sube
        // sin día); solo se conserva para reenganchar cuando vuelva la rutina.
        const routineLive = link.routineKey
          ? (await db.table('routines').where('uid').equals(link.routineKey).count()) > 0
          : false
        if (!routineLive) built.data.routineDayUid = link.dayKey
      }
    }
  }
  if (serverJsonbByteLength(built.data) > SYNC_SERVER_MAX_DATA_BYTES) {
    return { kind: 'failed', reason: 'invalid_data' }
  }

  let rowUid: string | undefined
  if (kind === 'uid') {
    rowUid = validWireUid(row.uid) ?? validWireUid(snapshot.uid) ?? validWireUid(snapshot.recordKey)
    if (!rowUid && typeof (row.uid ?? snapshot.uid) === 'string') {
      // Deja que el servidor rechace un uid no UUID en lugar de inventar identidad.
      rowUid = String(row.uid ?? snapshot.uid)
    }
    if (!rowUid) return { kind: 'failed', reason: 'unresolved_reference' }
  } else if (table !== 'profile') {
    rowUid = validWireUid(snapshot.uid) ?? validWireUid(row.uid)
  }

  const wire: SyncPushRow = {
    table,
    record_key: snapshot.recordKey,
    ...(rowUid ? { uid: rowUid } : {}),
    data: built.data,
    deleted: false,
    client_updated_at: timestamps.clientUpdatedAt,
    device: deviceId,
    send_id: sendId,
  }
  return {
    kind: 'ok',
    candidate: {
      key: keyOf(table, snapshot.recordKey),
      snapshot,
      wire,
      references: built.references,
      done: false,
    },
  }
}

const markFailedIfUnchanged = async (
  db: GymLabDB,
  snapshot: OutboxSnapshot,
  reason: string,
): Promise<boolean> =>
  db.transaction('rw', outboxTable(db), async () => {
    const current = await readOutboxEntry(db, snapshot)
    if (!current || !sameOutboxSnapshot(snapshot, current)) return false
    const next: SyncOutboxRow = { ...current, status: 'failed', lastError: reason }
    delete next.nextAttemptAt
    await outboxTable(db).put(next)
    return true
  })

const applyRetryFailure = async (
  db: GymLabDB,
  snapshot: OutboxSnapshot,
  code: string,
  now: Date,
  jitterMs: number,
): Promise<'retry' | 'failed' | 'skipped'> =>
  db.transaction('rw', outboxTable(db), async () => {
    const current = await readOutboxEntry(db, snapshot)
    if (!current || !sameOutboxSnapshot(snapshot, current)) return 'skipped'
    const retry = syncRetryFailure(current, code, now, jitterMs)
    const next: SyncOutboxRow = {
      ...current,
      status: retry.status,
      attempts: retry.attempts,
      lastError: retry.lastError,
    }
    if (retry.nextAttemptAt) next.nextAttemptAt = retry.nextAttemptAt
    else delete next.nextAttemptAt
    await outboxTable(db).put(next)
    return retry.status === 'failed' ? 'failed' : 'retry'
  })

const referenceState = async (
  db: GymLabDB,
  references: SyncWireReference[],
  confirmedKeys: Set<string>,
): Promise<'ready' | 'waiting' | 'blocked'> => {
  let waiting = false
  for (const ref of references) {
    const key = keyOf(ref.tableName, ref.recordKey)
    if (confirmedKeys.has(key)) continue
    const entry = asOutbox(
      await outboxTable(db)
        .where('[tableName+recordKey]')
        .equals([ref.tableName, ref.recordKey])
        .first(),
    )
    if (!entry || !isLiveOutboxStatus(entry.status)) continue
    if (entry.status === 'failed' && entry.nextAttemptAt === undefined) return 'blocked'
    waiting = true
  }
  return waiting ? 'waiting' : 'ready'
}

const orderedEntries = (entries: SyncOutboxRow[]): SyncOutboxRow[] =>
  entries.slice().sort((a, b) => {
    const orderDiff =
      (tableOrder.get(a.tableName) ?? SYNC_PUSH_ORDER.length) -
      (tableOrder.get(b.tableName) ?? SYNC_PUSH_ORDER.length)
    if (orderDiff !== 0) return orderDiff
    return (a.seq ?? 0) - (b.seq ?? 0)
  })

const requeueParentFailedChildren = async (
  db: GymLabDB,
  acceptedKeys: Set<string>,
  lookup: SyncWireLookup,
  deviceId: string,
): Promise<SyncOutboxRow[]> => {
  const failed = (await outboxTable(db).where('status').equals('failed').toArray()) as SyncOutboxRow[]
  const parentFailed = orderedEntries(failed.filter((entry) => entry.lastError === 'parent_failed'))
  const requeued: SyncOutboxRow[] = []
  for (const entry of parentFailed) {
    const normalized = await ensureSendIdForEntry(db, entry)
    if (!normalized) continue
    const snapshot = snapshotOf(normalized)
    const built = await buildCandidate(db, snapshot, deviceId, lookup)
    if (built.kind !== 'ok') continue
    const refs = built.candidate.references
    if (!refs.some((ref) => acceptedKeys.has(keyOf(ref.tableName, ref.recordKey)))) continue
    let blockedByOther = false
    for (const ref of refs) {
      if (acceptedKeys.has(keyOf(ref.tableName, ref.recordKey))) continue
      const parent = asOutbox(
        await outboxTable(db)
          .where('[tableName+recordKey]')
          .equals([ref.tableName, ref.recordKey])
          .first(),
      )
      if (parent && parent.status === 'failed' && parent.nextAttemptAt === undefined) {
        blockedByOther = true
        break
      }
    }
    if (blockedByOther) continue
    const updated = await db.transaction('rw', outboxTable(db), async () => {
      const current = await readOutboxEntry(db, snapshot)
      if (!current || !sameOutboxSnapshot(snapshot, current)) return undefined
      const next: SyncOutboxRow = { ...current, status: 'pending', attempts: 0 }
      delete next.nextAttemptAt
      delete next.lastError
      await outboxTable(db).put(next)
      return next
    })
    if (updated) requeued.push(updated)
  }
  return requeued
}

const runPush = async (deps: PushEngineDeps): Promise<SyncPushCycleResult> => {
  const start = await startSyncCycle(deps)
  if (!start.ok) {
    return {
      status: start.status,
      ...(start.reason ? { reason: start.reason } : {}),
      pushed: 0,
      failed: 0,
      remaining: start.remaining,
    }
  }
  const ctx = start.ctx
  const { db, accountId } = ctx
  const tick = ctx.tick
  const deviceId = ctx.deviceId
  const transport = deps.transport ?? defaultTransport
  const jitterMs = (): number =>
    deps.jitterMs ? Math.max(0, deps.jitterMs()) : Math.floor(Math.random() * 5_000)

  const confirmedKeys = new Set<string>()
  const counts = { pushed: 0, failed: 0 }
  let didCommunicate = false
  let outcome: Outcome = { status: 'done' }

  try {
    const initialEntries = (await outboxTable(db).toArray()) as SyncOutboxRow[]
    const selectionNow = new Date(tick()).toISOString()
    const eligible = orderedEntries(
      initialEntries.filter((entry) => isPushOutboxEligible(entry, selectionNow)),
    )
    const lookup = await loadLookup(db, initialEntries)
    const candidates: Candidate[] = []
    for (const entry of eligible) {
      const normalized = await ensureSendIdForEntry(db, entry)
      if (!normalized) continue
      const snapshot = snapshotOf(normalized)
      const built = await buildCandidate(db, snapshot, deviceId, lookup)
      if (built.kind === 'skipped') continue
      if (built.kind === 'failed') {
        if (await markFailedIfUnchanged(db, snapshot, built.reason)) counts.failed += 1
        continue
      }
      candidates.push(built.candidate)
    }

    const runtimeGuard = async (): Promise<Outcome | null> => {
      const failure = await ctx.guard()
      if (failure) return { status: failure.status, reason: failure.reason }
      return null
    }

    const markBatchFailed = async (items: Candidate[], reason: string): Promise<void> => {
      for (const item of items) {
        if (await markFailedIfUnchanged(db, item.snapshot, reason)) counts.failed += 1
        item.done = true
      }
    }

    const retryBatch = async (items: Candidate[], code: string): Promise<void> => {
      const now = new Date(tick())
      for (const item of items) {
        const result = await applyRetryFailure(db, item.snapshot, code, now, jitterMs())
        if (result === 'failed') counts.failed += 1
        item.done = true
      }
    }

    const processResponse = async (
      items: Candidate[],
      response: { results?: unknown },
    ): Promise<void> => {
      const results = Array.isArray(response?.results) ? response.results : []
      const byIndex = new Map<number, { status?: unknown; reason?: unknown }>()
      for (const raw of results) {
        if (!raw || typeof raw !== 'object') continue
        const item = raw as { index?: unknown; status?: unknown; reason?: unknown }
        if (typeof item.index === 'number') byIndex.set(item.index, item)
      }
      const processedAt = new Date(tick()).toISOString()
      const acceptedKeys = new Set<string>()
      const staleTables = new Set<string>()
      await db.transaction('rw', [outboxTable(db), tombstoneTable(db), stateTable(db)], async () => {
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i]
          const result = byIndex.get(i + 1)
          const current = await readOutboxEntry(db, item.snapshot)
          const unchanged = current !== undefined && sameOutboxSnapshot(item.snapshot, current)
          const status = result?.status
          if (status === 'applied' || status === 'stale') {
            confirmedKeys.add(item.key)
            acceptedKeys.add(item.key)
            if (current?.bootstrap && current.bootstrapCounted !== true) {
              await incrementBootstrapAckInTx(stateTable(db) as never, processedAt)
            }
            if (status === 'stale') {
              // S10 regla 9: un renacimiento deducido que el servidor ya tiene
              // (mismo contenido u hora, o ganado por otro teléfono en la misma
              // hora) se asienta sin reiniciar el cursor; el pull normal trae al
              // ganador si su revisión es posterior. Excepción T4h: si el envío ya
              // se reintentó (un intento anterior pudo aplicarse recortado y perder
              // la respuesta), hay que releer la tabla para tomar la hora efectiva.
              const deducedRevival =
                current?.revival === true &&
                current.op === 'upsert' &&
                (item.snapshot.attempts ?? 0) === 0
              if (!deducedRevival) staleTables.add(item.snapshot.tableName)
              if (deps.onConflict) {
                deps.onConflict({
                  tableName: item.snapshot.tableName,
                  recordKey: item.snapshot.recordKey,
                  clientUpdatedAt: item.snapshot.clientUpdatedAt,
                })
              }
            }
            if (!unchanged || !current) {
              // El servidor confirmó una versión que ya fue reemplazada en la outbox:
              // se conserva el cambio nuevo y se sube el piso de hora para que gane en
              // el próximo envío (incluso si cayó en el mismo milisegundo).
              if (current && isLiveOutboxStatus(current.status)) {
                const sentMs = Date.parse(item.wire.client_updated_at)
                const prevMs = current.lastAckedAt ? Date.parse(current.lastAckedAt) : Number.NaN
                const nextCurrent: SyncOutboxRow = {
                  ...current,
                  ...(current.bootstrap ? { bootstrapCounted: true } : {}),
                }
                if (Number.isFinite(sentMs) && (!Number.isFinite(prevMs) || sentMs > prevMs)) {
                  nextCurrent.lastAckedAt = item.wire.client_updated_at
                }
                if (
                  nextCurrent.lastAckedAt !== current.lastAckedAt ||
                  nextCurrent.bootstrapCounted !== current.bootstrapCounted
                ) {
                  await outboxTable(db).put(nextCurrent)
                }
              }
              continue
            }
            const next: SyncOutboxRow = {
              ...current,
              status: 'sent',
              attempts: 0,
              lastAckedAt: item.wire.client_updated_at,
              ...(current.bootstrap ? { bootstrapCounted: true } : {}),
            }
            delete next.revival
            delete next.nextAttemptAt
            delete next.lastError
            await outboxTable(db).put(next)
            counts.pushed += 1
            if (current.op === 'delete') {
              const stone = (await tombstoneTable(db).get([
                current.tableName,
                current.recordKey,
              ])) as SyncTombstoneRow | undefined
              if (stone) await tombstoneTable(db).put({ ...stone, pushedAt: processedAt })
            }
            continue
          }
          if (status === 'rejected') {
            const reason =
              typeof result?.reason === 'string' && result.reason !== '' ? result.reason : 'rejected'
            if (!unchanged || !current) continue
            const next: SyncOutboxRow = { ...current, status: 'failed', lastError: reason }
            delete next.nextAttemptAt
            await outboxTable(db).put(next)
            counts.failed += 1
            continue
          }
          // Resultado faltante o desconocido: no se marca sent; se reintenta con backoff.
          if (!unchanged || !current) continue
          const retry = syncRetryFailure(current, 'invalid_response', new Date(tick()), jitterMs())
          const next: SyncOutboxRow = {
            ...current,
            status: retry.status,
            attempts: retry.attempts,
            lastError: retry.lastError,
          }
          if (retry.nextAttemptAt) next.nextAttemptAt = retry.nextAttemptAt
          else delete next.nextAttemptAt
          await outboxTable(db).put(next)
          if (retry.status === 'failed') counts.failed += 1
        }
      })
      for (const item of items) item.done = true
      if (staleTables.size > 0) await markPullResetTables(db, staleTables)
      if (acceptedKeys.size > 0) {
        const requeued = await requeueParentFailedChildren(db, acceptedKeys, lookup, deviceId)
        for (const entry of requeued) {
          const snapshot = snapshotOf(entry)
          const built = await buildCandidate(db, snapshot, deviceId, lookup)
          if (built.kind === 'skipped') continue
          if (built.kind === 'failed') {
            if (await markFailedIfUnchanged(db, snapshot, built.reason)) counts.failed += 1
            continue
          }
          const existing = candidates.find((candidate) => candidate.key === built.candidate.key)
          if (existing) {
            existing.snapshot = built.candidate.snapshot
            existing.wire = built.candidate.wire
            existing.references = built.candidate.references
            existing.done = false
          } else {
            candidates.push(built.candidate)
          }
        }
        if (requeued.length > 0) {
          candidates.sort((a, b) => {
            const orderDiff =
              (tableOrder.get(a.snapshot.tableName) ?? SYNC_PUSH_ORDER.length) -
              (tableOrder.get(b.snapshot.tableName) ?? SYNC_PUSH_ORDER.length)
            if (orderDiff !== 0) return orderDiff
            return (a.snapshot.seq ?? 0) - (b.snapshot.seq ?? 0)
          })
        }
      }
    }

    const sendItems = async (items: Candidate[]): Promise<Outcome | null> => {
      const guard = await runtimeGuard()
      if (guard) return guard
      try {
        const response = await transport.push(
          items.map((item) => item.wire),
          { userId: accountId },
        )
        didCommunicate = true
        if (!response || typeof response !== 'object' || !Array.isArray(response.results)) {
          throw new SyncPushTransportError('server', 'invalid_response')
        }
        await processResponse(items, response as { results?: unknown })
        return null
      } catch (rawError) {
        const error = normalizeSyncTransportError(rawError)
        switch (error.kind) {
          case 'too_large': {
            if (items.length === 1) {
              await markBatchFailed(items, error.code ?? 'batch_too_large')
              return null
            }
            const mid = Math.ceil(items.length / 2)
            const left = await sendItems(items.slice(0, mid))
            if (left) return left
            return sendItems(items.slice(mid))
          }
          case 'quota_exceeded':
            // D4/U8: no se toca la cola; el ciclo se detiene y el estado guarda el error.
            return { status: 'retry', errorCode: error.code ?? 'quota_exceeded' }
          case 'unauthorized':
            return { status: 'needs_reauth', errorCode: error.code ?? 'unauthorized' }
          case 'offline':
            return { status: 'offline', errorCode: error.code ?? 'offline' }
          case 'network':
            await retryBatch(items, error.code ?? 'network')
            return { status: 'offline', errorCode: error.code ?? 'network' }
          case 'invalid_batch':
            await markBatchFailed(items, error.code ?? 'invalid_batch')
            return null
          default:
            await retryBatch(items, error.code ?? error.kind)
            return { status: 'retry', errorCode: error.code ?? error.kind }
        }
      }
    }

    let stop: Outcome | null = null
    while (!stop) {
      const pending = candidates.filter((candidate) => !candidate.done)
      if (pending.length === 0) break
      const ready: Candidate[] = []
      let progressed = false
      for (const candidate of pending) {
        const state = await referenceState(db, candidate.references, confirmedKeys)
        if (state === 'blocked') {
          if (await markFailedIfUnchanged(db, candidate.snapshot, 'parent_failed')) {
            counts.failed += 1
          }
          candidate.done = true
          progressed = true
          continue
        }
        if (state === 'ready') ready.push(candidate)
      }
      if (ready.length === 0) {
        if (!progressed) break
        continue
      }
      let index = 0
      while (index < ready.length && !stop) {
        const batch: Candidate[] = []
        let batchBytes = 2
        while (index < ready.length && batch.length < SYNC_PUSH_MAX_ROWS) {
          const candidate = ready[index]
          const current = await readOutboxEntry(db, candidate.snapshot)
          if (!current || !sameOutboxSnapshot(candidate.snapshot, current)) {
            candidate.done = true
            index += 1
            continue
          }
          const rowBytes = serverJsonbByteLength(candidate.wire)
          const addedBytes = rowBytes + (batch.length > 0 ? 2 : 0)
          if (batch.length > 0 && batchBytes + addedBytes > SYNC_PUSH_MAX_BYTES) break
          batch.push(candidate)
          batchBytes += addedBytes
          index += 1
        }
        if (batch.length === 0) continue
        const outcomeFromBatch = await sendItems(batch)
        if (outcomeFromBatch) stop = outcomeFromBatch
      }
    }
    if (stop) outcome = stop
  } finally {
    await ctx.release()
  }

  if (outcome.status === 'done') {
    await ctx.saveState({
      status: 'idle',
      clearError: true,
      ...(didCommunicate ? { lastSyncAt: new Date(tick()).toISOString() } : {}),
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

  return {
    status: outcome.status,
    ...(outcome.reason ? { reason: outcome.reason } : {}),
    ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
    pushed: counts.pushed,
    failed: counts.failed,
    remaining: await countLiveOutbox(db),
  }
}

export const createPushEngine = (deps: PushEngineDeps): PushEngine => ({
  push: () => runPush(deps),
})

export const pushOutbox = (deps: PushEngineDeps): Promise<SyncPushCycleResult> => runPush(deps)