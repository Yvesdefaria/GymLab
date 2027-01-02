// F150 U7 (S10): primera subida de la base de la cuenta. Encola en lotes que ceden
// al navegador, conserva la hora original de cada registro como clientUpdatedAt,
// es reanudable (solo agrega lo que falta; nunca pisa una edición más nueva) y deja
// el progreso total/subido en syncState para la línea de estado.
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import {
  SYNC_PUSH_ORDER,
  buildDeleteOutboxRow,
  buildTombstoneRow,
  buildUpsertOutboxRow,
  shouldSyncRow,
  tombstoneIdentityData,
  type SyncOutboxRow,
  type SyncStateRow,
  type SyncTombstoneRow,
} from '@/domain/sync'
import { identityKindOf, recordIdentity } from '@/domain/recordIdentity'
import {
  effectiveClientUpdatedAt,
  type LegacyLinkUploadChange,
  type LegacyLinkUploadPlan,
} from '@/domain/legacyLink'
import type { TableName } from '@/domain/tableRegistry'

export const BOOTSTRAP_PROGRESS_ROW = 'bootstrapProgress'
export const LEGACY_LINK_PLAN_ROW = 'legacyLinkUploadPlan'

export interface BootstrapProgress {
  total: number
  uploaded: number
  enqueuedAt?: string
  doneAt?: string
  source?: 'save' | 'merge' | 'accountOnly'
  failed?: number
}

export const readBootstrapProgress = async (db: GymLabDB): Promise<BootstrapProgress | null> => {
  try {
    const row = (await db.table('syncState').get(BOOTSTRAP_PROGRESS_ROW)) as
      | Partial<SyncStateRow>
      | undefined
    const progress = row?.bootstrapProgress
    if (!progress || typeof progress.total !== 'number') return null
    return progress as BootstrapProgress
  } catch {
    return null
  }
}

export const readLegacyLinkUploadPlan = async (
  db: GymLabDB,
): Promise<LegacyLinkUploadPlan | null> => {
  try {
    const row = (await db.table('syncState').get(LEGACY_LINK_PLAN_ROW)) as
      | Partial<SyncStateRow>
      | undefined
    return row?.legacyLinkUploadPlan ?? null
  } catch {
    return null
  }
}

export const clearLegacyLinkUploadPlan = async (db: GymLabDB): Promise<void> => {
  try {
    await db.table('syncState').delete(LEGACY_LINK_PLAN_ROW)
  } catch {
    // Best-effort.
  }
}

type StateLike = {
  get(key: string): Promise<unknown>
  put(row: unknown): Promise<unknown>
}

// Suma una fila aceptada por el servidor al contador de subida (se llama dentro de
// la transacción de push; nunca cuenta dos veces la misma entrada).
export const incrementBootstrapAckInTx = async (
  stateTable: StateLike,
  nowIso: string,
): Promise<void> => {
  try {
    const row = (await stateTable.get(BOOTSTRAP_PROGRESS_ROW)) as
      | Partial<SyncStateRow>
      | undefined
    const progress = row?.bootstrapProgress as BootstrapProgress | undefined
    if (!progress || typeof progress.total !== 'number') return
    const uploaded = Math.min(progress.total, Math.max(0, progress.uploaded ?? 0) + 1)
    const next: BootstrapProgress = {
      ...progress,
      uploaded,
      ...(uploaded >= progress.total && progress.total > 0 ? { doneAt: nowIso } : {}),
    }
    await stateTable.put({ key: BOOTSTRAP_PROGRESS_ROW, bootstrapProgress: next })
  } catch {
    // El contador es best-effort; la cola y el envío no se afectan.
  }
}

export const writeBootstrapProgress = async (
  db: GymLabDB,
  progress: BootstrapProgress,
): Promise<void> => {
  await db.table('syncState').put({
    key: BOOTSTRAP_PROGRESS_ROW,
    bootstrapProgress: progress,
  } as SyncStateRow)
}

export const markBootstrapStateDone = async (
  db: GymLabDB,
  input: { total: number; source: 'save' | 'merge' | 'accountOnly'; nowIso: string },
): Promise<void> => {
  await db.transaction('rw', db.table('syncState'), async () => {
    const current = (await db.table('syncState').get('state')) as SyncStateRow | undefined
    const next: SyncStateRow = {
      ...(current ?? { key: 'state' }),
      key: 'state',
      bootstrap: { done: true, total: input.total, source: input.source },
    }
    await db.table('syncState').put(next)
  })
}

export interface FirstUploadOptions {
  nowIso: string
  chunkSize?: number
  yieldFn?: () => Promise<void>
  onTotal?: (total: number) => Promise<void> | void
}

const DEFAULT_CHUNK = 100

const defaultYield = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof setTimeout === 'function') setTimeout(resolve, 0)
    else resolve()
  })

const outboxKey = (tableName: string, recordKey: string): string => `${tableName}\u0000${recordKey}`

const putUpsert = async (
  tx: { table: (name: string) => unknown },
  input: {
    tableName: string
    recordKey: string
    uid?: string
    clientUpdatedAt: string
    createdAt: string
  },
): Promise<'new' | 'updated' | 'skipped'> => {
  const outbox = tx.table('syncOutbox') as {
    where(index: string): { equals(key: unknown): { first(): Promise<unknown> } }
    put(row: unknown): Promise<unknown>
  }
  const existing = (await outbox
    .where('[tableName+recordKey]')
    .equals([input.tableName, input.recordKey])
    .first()) as SyncOutboxRow | undefined
  if (existing) {
    if (existing.bootstrap) return 'skipped'
    if (existing.status !== 'pending' && existing.status !== 'failed') return 'skipped'
    // F150 U7 (S6/S7): la primera subida manda con la hora original de la fila
    // actual; una entrada previa de la captura (p. ej. el perfil por defecto al
    // abrir la cuenta vacía) no puede conservar su hora más nueva.
    await outbox.put({
      ...buildUpsertOutboxRow(existing, {
        tableName: input.tableName,
        recordKey: input.recordKey,
        ...(input.uid ? { uid: input.uid } : {}),
        clientUpdatedAt: input.clientUpdatedAt,
        createdAt: input.createdAt,
      }),
      bootstrap: true,
    })
    return 'updated'
  }
  const row: SyncOutboxRow = {
    ...buildUpsertOutboxRow(undefined, {
      tableName: input.tableName,
      recordKey: input.recordKey,
      ...(input.uid ? { uid: input.uid } : {}),
      clientUpdatedAt: input.clientUpdatedAt,
      createdAt: input.createdAt,
    }),
    bootstrap: true,
  }
  await outbox.put(row)
  return 'new'
}

const markExistingBootstrap = async (
  tx: { table: (name: string) => unknown },
  existing: SyncOutboxRow,
): Promise<SyncOutboxRow | null> => {
  if (existing.bootstrap) return existing
  if (existing.status !== 'pending' && existing.status !== 'failed') return null
  const next: SyncOutboxRow = { ...existing, bootstrap: true }
  await (tx.table('syncOutbox') as { put(row: unknown): Promise<unknown> }).put(next)
  return next
}

const putDelete = async (
  tx: { table: (name: string) => unknown },
  input: {
    tableName: string
    recordKey: string
    uid?: string
    deletedAt: string
    data?: Record<string, unknown>
  },
): Promise<'new' | 'updated' | 'skipped'> => {
  const outbox = tx.table('syncOutbox') as {
    where(index: string): { equals(key: unknown): { first(): Promise<unknown> } }
    put(row: unknown): Promise<unknown>
  }
  const tombstones = tx.table('syncTombstones') as {
    get(key: unknown): Promise<unknown>
    put(row: unknown): Promise<unknown>
  }
  const existing = (await outbox
    .where('[tableName+recordKey]')
    .equals([input.tableName, input.recordKey])
    .first()) as SyncOutboxRow | undefined
  if (existing) {
    if (existing.bootstrap) return 'skipped'
    const marked = await markExistingBootstrap(tx, existing)
    return marked ? 'updated' : 'skipped'
  }
  const existingStone = (await tombstones.get([input.tableName, input.recordKey])) as
    | SyncTombstoneRow
    | undefined
  const stone = buildTombstoneRow(existingStone, {
    tableName: input.tableName,
    recordKey: input.recordKey,
    ...(input.uid ? { uid: input.uid } : {}),
    deletedAt: input.deletedAt,
    ...(input.data ? { data: input.data } : {}),
  })
  await tombstones.put(stone)
  const row: SyncOutboxRow = {
    ...buildDeleteOutboxRow(undefined, {
      tableName: input.tableName,
      recordKey: input.recordKey,
      ...(input.uid ? { uid: input.uid } : {}),
      deletedAt: input.deletedAt,
      clientUpdatedAt: input.deletedAt,
    }),
    bootstrap: true,
  }
  await outbox.put(row)
  return 'new'
}

const readTableRowKeys = async (db: GymLabDB, tableName: string): Promise<unknown[]> => {
  const table = db.table(tableName) as unknown as {
    toCollection(): { primaryKeys(): Promise<unknown[]> }
  }
  return table.toCollection().primaryKeys()
}

// Encola todas las filas sincronizables de la cuenta (cuenta vacía en el servidor).
// Reanudable: las entradas ya encoladas no se duplican ni se sobreescriben.
export const enqueueAllSyncableRows = async (
  db: GymLabDB,
  options: FirstUploadOptions,
): Promise<{ total: number }> => {
  const chunkSize = Math.max(1, options.chunkSize ?? DEFAULT_CHUNK)
  const yieldFn = options.yieldFn ?? defaultYield
  let total = 0
  for (const tableName of SYNC_PUSH_ORDER) {
    if (!db.tables.some((table) => table.name === tableName)) continue
    const keys = await readTableRowKeys(db, tableName)
    for (let i = 0; i < keys.length; i += chunkSize) {
      const chunkKeys = keys.slice(i, i + chunkSize)
      const rows = (await db
        .table(tableName)
        .bulkGet(chunkKeys as never[])) as Array<Record<string, unknown> | undefined>
      const entries: Array<{
        tableName: string
        recordKey: string
        uid?: string
        clientUpdatedAt: string
      }> = []
      for (const row of rows) {
        if (!row) continue
        if (!shouldSyncRow(tableName, row)) continue
        if (!identityKindOf(tableName)) continue
        const recordKey = recordIdentity(tableName, row)
        if (!recordKey) continue
        entries.push({
          tableName,
          recordKey,
          ...(typeof row.uid === 'string' && row.uid !== '' ? { uid: row.uid } : {}),
          clientUpdatedAt: effectiveClientUpdatedAt(row),
        })
      }
      if (entries.length > 0) {
        let added = 0
        await db.transaction('rw', db.table('syncOutbox'), async (tx) => {
          for (const entry of entries) {
            const outcome = await putUpsert(tx as unknown as { table: (name: string) => unknown }, {
              ...entry,
              createdAt: options.nowIso,
            })
            // Solo cuenta lo que entra como bootstrap: una fila ya enviada por un
            // ciclo normal (entrada `sent` sin flag) no infla el total, y un reintento
            // del encolado no re-cuenta lo ya encolado.
            if (outcome !== 'skipped') added += 1
          }
        })
        total += added
        if (added > 0 && options.onTotal) await options.onTotal(total)
      }
      await yieldFn()
    }
  }
  return { total }
}

// Encola solo las identidades que escribió la unión (registros y borrados).
export const enqueueMergePlanChanges = async (
  db: GymLabDB,
  plan: LegacyLinkUploadPlan,
  options: FirstUploadOptions,
): Promise<{ total: number }> => {
  const chunkSize = Math.max(1, options.chunkSize ?? DEFAULT_CHUNK)
  const yieldFn = options.yieldFn ?? defaultYield
  const changes: LegacyLinkUploadChange[] = plan.changes
  let total = 0
  for (let i = 0; i < changes.length; i += chunkSize) {
    const chunk = changes.slice(i, i + chunkSize)
    let added = 0
    await db.transaction(
      'rw',
      [db.table('syncOutbox'), db.table('syncTombstones')],
      async (tx) => {
        for (const change of chunk) {
          const helper = tx as unknown as { table: (name: string) => unknown }
          const tableName = change.tableName as TableName
          let outcome: 'new' | 'updated' | 'skipped'
          if (change.deleted) {
            const data =
              change.data ??
              (identityKindOf(tableName)
                ? tombstoneIdentityData(tableName, {
                    localDate: change.recordKey,
                    claimKey: change.recordKey,
                    key: change.recordKey,
                  })
                : {})
            outcome = await putDelete(helper, {
              tableName: change.tableName,
              recordKey: change.recordKey,
              ...(change.uid ? { uid: change.uid } : {}),
              deletedAt: options.nowIso,
              ...(Object.keys(data).length > 0 ? { data } : {}),
            })
          } else {
            outcome = await putUpsert(helper, {
              tableName: change.tableName,
              recordKey: change.recordKey,
              ...(change.uid ? { uid: change.uid } : {}),
              clientUpdatedAt: change.clientUpdatedAt ?? '1970-01-01T00:00:00.000Z',
              createdAt: options.nowIso,
            })
          }
          if (outcome !== 'skipped') added += 1
        }
      },
    )
    total += added
    if (added > 0 && options.onTotal) await options.onTotal(total)
    await yieldFn()
  }
  return { total }
}

export const countBootstrapOutbox = async (
  db: GymLabDB,
): Promise<{ live: number; failed: number; totalBootstrap: number }> => {
  try {
    const rows = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
    let live = 0
    let failed = 0
    let totalBootstrap = 0
    for (const row of rows) {
      if (!row.bootstrap) continue
      totalBootstrap += 1
      if (row.status === 'pending') live += 1
      else if (row.status === 'failed') failed += 1
    }
    return { live, failed, totalBootstrap }
  } catch {
    return { live: 0, failed: 0, totalBootstrap: 0 }
  }
}

export const outboxIdentityKey = outboxKey
