// Propósito: servidor falso en memoria con el contrato de sync_push (SQL U1) para probar el motor de subida U4: LWW C7, recorte de reloj, validación por fila, cuota y corte de red tras commit.
// Cubre: F150 U4 (diseño §3.4, §4.3, §8 fila U4) · Ejecutar: helper de tests de sincronizacion
import { SYNC_TABLE_IDENTITIES } from '@/domain/recordIdentity'
import { SYNCED_META_KEYS } from '@/domain/metaKeys'
import {
  SyncPushTransportError,
  type SyncPushResponse,
  type SyncPushResultRow,
  type SyncPushRow,
  type SyncPushTransport,
} from '@/domain/sync'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const META_KEYS = new Set<string>(SYNCED_META_KEYS)
const IDENTITY = new Map<string, string>(SYNC_TABLE_IDENTITIES.map(({ table, kind }) => [table, kind]))

const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length
const asUuid = (value: unknown): string | null => {
  if (typeof value !== 'string' || value === '') return null
  return UUID_RE.test(value) ? value.toLowerCase() : null
}
const parseDate = (value: unknown): number | null => {
  if (typeof value !== 'string' || value === '') return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}
const validLocalDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

interface StoredRecord {
  table: string
  recordKey: string
  uid: string | null
  data: Record<string, unknown>
  deleted: boolean
  deletedAt: number | null
  clientUpdatedAt: number
  serverUpdatedAt: number
  revision: number
}

export interface FakeSyncServerOptions {
  now?: () => Date
  quotaRows?: number
  quotaBytes?: number
}

export class FakeSyncServer {
  private readonly now: () => Date
  private readonly quotaRows: number
  private readonly quotaBytes: number
  private readonly users = new Map<string, Map<string, StoredRecord>>()
  private revision = 0
  private clockMs = 0
  // Simula respuesta perdida por corte de red después de que el servidor aplicó el lote.
  failNetworkAfterNextPush = false

  constructor(options: FakeSyncServerOptions = {}) {
    this.now = options.now ?? (() => new Date())
    this.quotaRows = options.quotaRows ?? 50_000
    this.quotaBytes = options.quotaBytes ?? 20 * 1024 * 1024
  }

  private tickNow(): number {
    const base = this.now().getTime()
    this.clockMs = Math.max(base, this.clockMs + 1)
    return this.clockMs
  }

  private recordsOf(userId: string): Map<string, StoredRecord> {
    const key = userId.toLowerCase()
    let map = this.users.get(key)
    if (!map) {
      map = new Map()
      this.users.set(key, map)
    }
    return map
  }

  recordsFor(userId: string): StoredRecord[] {
    return [...this.recordsOf(userId).values()].map((record) => ({
      ...record,
      data: JSON.parse(JSON.stringify(record.data)) as Record<string, unknown>,
    }))
  }

  record(userId: string, table: string, recordKey: string): StoredRecord | undefined {
    return this.users.get(userId.toLowerCase())?.get(`${table}\u0000${recordKey}`)
  }

  push(userId: string, rows: SyncPushRow[]): SyncPushResponse {
    if (!Array.isArray(rows)) throw new SyncPushTransportError('server', 'invalid_batch')
    if (rows.length > 500 || bytes(rows) > 1_048_576) {
      throw new SyncPushTransportError('too_large', 'batch_too_large')
    }
    const source = this.recordsOf(userId)
    const staged = new Map(
      [...source.entries()].map(([key, value]) => [
        key,
        { ...value, data: JSON.parse(JSON.stringify(value.data)) as Record<string, unknown> },
      ]),
    )
    let usedRows = staged.size
    let usedBytes = [...staged.values()].reduce((sum, r) => sum + bytes(r.data), 0)

    const results: SyncPushResultRow[] = []
    rows.forEach((row, index) => {
      const i = index + 1
      const reject = (reason: string): void => {
        results.push({ index: i, status: 'rejected', reason })
      }
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        reject('invalid_fields')
        return
      }
      const table = row.table
      const kind = IDENTITY.get(table)
      if (!kind) {
        reject('unknown_table')
        return
      }
      const data = row.data
      if (!data || typeof data !== 'object' || Array.isArray(data) || bytes(data) > 65_536) {
        reject('invalid_data')
        return
      }
      let uid: string | null = null
      let deleted = false
      let clientMs: number | null = null
      let deletedMs: number | null = null
      try {
        if (row.uid !== undefined && row.uid !== null && row.uid !== '') {
          uid = asUuid(row.uid)
          if (!uid) throw new Error('uid')
        }
        deleted = row.deleted === true
        if (row.device !== undefined && row.device !== null && row.device !== '') {
          if (typeof row.device !== 'string' || row.device.length > 64) throw new Error('device')
        }
        clientMs = parseDate(row.client_updated_at)
        if (clientMs === null) throw new Error('ts')
        if (deleted) {
          deletedMs = parseDate(row.deleted_at)
          if (deletedMs === null) throw new Error('deleted_at')
        }
      } catch {
        reject('invalid_fields')
        return
      }

      let key: string | null = null
      switch (kind) {
        case 'uid':
          if (!uid) key = null
          else if (data.uid !== undefined && data.uid !== null && String(data.uid) !== uid) key = null
          else key = uid
          break
        case 'local_date':
          key = validLocalDate(data.localDate) ? data.localDate : null
          break
        case 'claim_key': {
          const claim = data.claimKey
          key = typeof claim === 'string' && claim.trim() !== '' && claim.length <= 120 ? claim : null
          break
        }
        case 'singleton':
          key = '1'
          break
        case 'exercise_note': {
          const raw = data.exerciseId
          const text = typeof raw === 'number' ? String(raw) : raw
          key = typeof text === 'string' && /^\d{1,9}$/.test(text) ? `ex:${text}` : null
          break
        }
        case 'meta_key':
          key = typeof data.key === 'string' && META_KEYS.has(data.key) ? data.key : null
          break
        case 'supplement': {
          const hint = row.record_key
          if (typeof hint === 'string' && /^seed:[a-z0-9-]{1,60}$/.test(hint)) key = hint
          else if (uid) key = uid
          else key = null
          break
        }
      }
      const hint = row.record_key
      if (key !== null && typeof hint === 'string' && hint !== '' && hint !== key) key = null
      if (key === null) {
        reject('invalid_key')
        return
      }

      const rowNow = this.tickNow()
      const ts = Math.min(clientMs!, rowNow)
      const delAt = deleted ? Math.min(deletedMs!, rowNow) : null
      const mapKey = `${table}\u0000${key}`
      const current = staged.get(mapKey)
      if (!current) {
        if (usedRows + 1 > this.quotaRows || usedBytes + bytes(data) > this.quotaBytes) {
          throw new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
        }
        const record: StoredRecord = {
          table,
          recordKey: key,
          uid,
          data: JSON.parse(JSON.stringify(data)) as Record<string, unknown>,
          deleted,
          deletedAt: delAt,
          clientUpdatedAt: ts,
          serverUpdatedAt: rowNow,
          revision: ++this.revision,
        }
        staged.set(mapKey, record)
        usedRows += 1
        usedBytes += bytes(data)
        results.push({ index: i, status: 'applied' })
        return
      }
      const currentEff = current.deleted ? current.deletedAt! : current.clientUpdatedAt
      const effective = deleted ? delAt! : ts
      const wins = effective > currentEff || (effective === currentEff && deleted && !current.deleted)
      if (!wins) {
        results.push({ index: i, status: 'stale' })
        return
      }
      const projected = usedBytes - bytes(current.data) + bytes(data)
      if (projected > this.quotaBytes) {
        throw new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
      }
      const updated: StoredRecord = {
        table,
        recordKey: key,
        uid,
        data: JSON.parse(JSON.stringify(data)) as Record<string, unknown>,
        deleted,
        deletedAt: delAt,
        clientUpdatedAt: ts,
        serverUpdatedAt: rowNow,
        revision: ++this.revision,
      }
      staged.set(mapKey, updated)
      usedBytes = projected
      results.push({ index: i, status: 'applied' })
    })

    this.users.set(userId.toLowerCase(), staged)
    if (this.failNetworkAfterNextPush) {
      this.failNetworkAfterNextPush = false
      throw new SyncPushTransportError('network', 'network')
    }
    return { results }
  }
}

export interface FakeTransportCall {
  userId: string
  rows: SyncPushRow[]
}

export type FakeSyncTransport = SyncPushTransport & {
  readonly calls: FakeTransportCall[]
  readonly rawCalls: Array<{ userId: string; rows: SyncPushRow[] }>
}

export const createFakeSyncTransport = (
  server: FakeSyncServer,
  hooks: {
    beforeCall?: (call: { userId: string; rows: SyncPushRow[]; index: number }) =>
      | void
      | Promise<void>
  } = {},
): FakeSyncTransport => {
  const calls: FakeTransportCall[] = []
  const rawCalls: Array<{ userId: string; rows: SyncPushRow[] }> = []
  return {
    calls,
    rawCalls,
    async push(rows, options) {
      const copy = JSON.parse(JSON.stringify(rows)) as SyncPushRow[]
      const call = { userId: options.userId, rows: copy }
      calls.push(call)
      rawCalls.push({ userId: options.userId, rows })
      await hooks.beforeCall?.({
        userId: options.userId,
        rows: JSON.parse(JSON.stringify(rows)) as SyncPushRow[],
        index: calls.length - 1,
      })
      return server.push(options.userId, rows)
    },
  }
}
