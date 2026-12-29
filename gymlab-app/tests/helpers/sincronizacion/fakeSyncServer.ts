// Propósito: servidor falso en memoria con el contrato de sync_push (SQL U1) para probar el motor de subida U4: LWW C7, recorte de reloj, validación por fila, cuota, memoria de envíos recortados (D1) y corte de red tras commit.
// Cubre: F150 U4 (diseño §3.4, §4.3, §8 fila U4) · Ejecutar: helper de tests de sincronizacion
import { SYNC_TABLE_IDENTITIES } from '@/domain/recordIdentity'
import { SYNCED_META_KEYS } from '@/domain/metaKeys'
import type { SyncPullRow } from '@/domain/syncPull'
import {
  SyncPushTransportError,
  serverJsonbByteLength,
  serverJsonbText,
  type SyncPushResponse,
  type SyncPushResultRow,
  type SyncPushRow,
  type SyncPushTransport,
} from '@/domain/sync'

const META_KEYS = new Set<string>(SYNCED_META_KEYS)
const IDENTITY = new Map<string, string>(SYNC_TABLE_IDENTITIES.map(({ table, kind }) => [table, kind]))
const MAX_BATCH_BYTES = 1_048_576
const MAX_DATA_BYTES = 65_536

const codePoints = (value: string): number => [...value].length
const compactBytes = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).length

// Texto jsonb con los espacios que agrega Postgres (medida del servidor y ->>).
const jsonbText = (value: unknown): string => serverJsonbText(value)

// Equivalente a jsonb ->> 'campo': null queda null; escalares a texto; objeto/arreglo a su texto jsonb.
const asText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return jsonbText(value)
}

const parseUuid = (text: string): string | null => {
  let raw = text.trim()
  if (raw.startsWith('{') && raw.endsWith('}')) raw = raw.slice(1, -1)
  if (!/^[0-9a-fA-F-]+$/.test(raw)) return null
  const hex = raw.replace(/-/g, '')
  if (hex.length !== 32) return null
  const lower = hex.toLowerCase()
  return `${lower.slice(0, 8)}-${lower.slice(8, 12)}-${lower.slice(12, 16)}-${lower.slice(16, 20)}-${lower.slice(20)}`
}

const parsePgBoolean = (text: string): boolean | null => {
  const normalized = text.trim().toLowerCase()
  if (['1', 't', 'tr', 'tru', 'true', 'y', 'ye', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'f', 'fa', 'fal', 'fals', 'false', 'n', 'no', 'of', 'off'].includes(normalized)) return false
  return null
}

// Conserva microsegundos (Postgres timestamptz) como fracción de milisegundo.
const parseDate = (text: string | null): number | null => {
  if (text === null || text === '') return null
  const match =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(
      text.trim(),
    )
  if (match) {
    const zone = match[4] ?? 'Z'
    const base = Date.parse(`${match[1]}T${match[2]}${zone}`)
    if (!Number.isFinite(base)) return null
    const micros = match[3] ? Number((match[3] + '000000').slice(0, 6)) : 0
    return base + micros / 1000
  }
  const ms = Date.parse(text)
  return Number.isFinite(ms) ? ms : null
}

const validLocalDate = (value: string | null): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  if (y < 1) return false
  const date = new Date(Date.UTC(y, m - 1, d))
  date.setUTCFullYear(y)
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

const btrimSpaces = (value: string): string => value.replace(/^ +| +$/g, '')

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
  deviceId: string | null
}

interface ClippedSend {
  table: string
  recordKey: string
  sendId: string
  rawClientUpdatedAt: number
  rawDeletedAt: number | null
  appliedAt: number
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
  private readonly clipped = new Map<string, Map<string, ClippedSend>>()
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

  private clippedOf(userId: string): Map<string, ClippedSend> {
    const key = userId.toLowerCase()
    let map = this.clipped.get(key)
    if (!map) {
      map = new Map()
      this.clipped.set(key, map)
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

  // Contrato sync_pull: cursors por tabla (tabla ausente o inválida = 0), orden por
  // revisión ascendente, límite 1..1000 y solo filas del usuario.
  pull(userId: string, cursors: Record<string, unknown> = {}, limit = 500): SyncPullRow[] {
    const source = this.users.get(userId.toLowerCase())
    if (!source) return []
    const requested = typeof limit === 'number' && Number.isFinite(limit) ? Math.trunc(limit) : 500
    const maxRows = Math.min(Math.max(requested, 1), 1000)
    const cursorOf = (table: string): number => {
      const raw = cursors?.[table]
      if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) return raw
      if (typeof raw === 'string' && /^\d{1,18}$/.test(raw)) {
        const parsed = Number(raw)
        return Number.isSafeInteger(parsed) ? parsed : 0
      }
      return 0
    }
    return [...source.values()]
      .filter((record) => record.revision > cursorOf(record.table))
      .sort((a, b) => a.revision - b.revision)
      .slice(0, maxRows)
      .map((record) => ({
        table_name: record.table,
        record_key: record.recordKey,
        uid: record.uid,
        data: JSON.parse(JSON.stringify(record.data)) as Record<string, unknown>,
        deleted: record.deleted,
        deleted_at: record.deletedAt === null ? null : new Date(record.deletedAt).toISOString(),
        client_updated_at: new Date(record.clientUpdatedAt).toISOString(),
        server_updated_at: new Date(record.serverUpdatedAt).toISOString(),
        revision: record.revision,
      }))
  }

  clippedSendsFor(userId: string): ClippedSend[] {
    return [...(this.clipped.get(userId.toLowerCase())?.values() ?? [])].map((entry) => ({ ...entry }))
  }

  purgeClippedSends(days = 90): number {
    const cutoff = this.now().getTime() - Math.max(days, 90) * 24 * 3600 * 1000
    let removed = 0
    for (const map of this.clipped.values()) {
      for (const [key, entry] of map) {
        if (entry.appliedAt < cutoff) {
          map.delete(key)
          removed += 1
        }
      }
    }
    return removed
  }

  push(userId: string, rows: SyncPushRow[]): SyncPushResponse {
    if (!Array.isArray(rows)) throw new SyncPushTransportError('invalid_batch', 'invalid_batch')
    if (rows.length > 500 || serverJsonbByteLength(rows) > MAX_BATCH_BYTES) {
      throw new SyncPushTransportError('too_large', 'batch_too_large')
    }
    const source = this.recordsOf(userId)
    const clippedMap = this.clippedOf(userId)
    const staged = new Map(
      [...source.entries()].map(([key, value]) => [
        key,
        { ...value, data: JSON.parse(JSON.stringify(value.data)) as Record<string, unknown> },
      ]),
    )
    let usedRows = staged.size + clippedMap.size
    let usedBytes =
      [...staged.values()].reduce((sum, r) => sum + compactBytes(r.data), 0) +
      [...clippedMap.values()].reduce((sum, entry) => sum + compactBytes(entry), 0)
    const newClipped: ClippedSend[] = []
    const clippedStagedKeys = new Set<string>()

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
      const data = row.data as unknown
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        reject('invalid_data')
        return
      }
      if (serverJsonbByteLength(data) > MAX_DATA_BYTES) {
        reject('invalid_data')
        return
      }
      const rec = data as Record<string, unknown>
      let uid: string | null = null
      let deleted = false
      let deviceId: string | null = null
      let rawClientMs: number | null = null
      let rawDeletedMs: number | null = null
      let sendId = ''
      try {
        const uidText = asText(row.uid)
        if (uidText !== null && uidText !== '') {
          uid = parseUuid(uidText)
          if (!uid) throw new Error('uid')
        }
        const deletedText = asText(row.deleted)
        if (deletedText === null) {
          deleted = false
        } else {
          const parsed = parsePgBoolean(deletedText)
          if (parsed === null) throw new Error('deleted')
          deleted = parsed
        }
        const deviceText = asText(row.device)
        deviceId = deviceText === null || deviceText === '' ? null : deviceText
        if (deviceId !== null && codePoints(deviceId) > 64) throw new Error('device')
        rawClientMs = parseDate(asText(row.client_updated_at))
        if (rawClientMs === null) throw new Error('ts')
        if (deleted) {
          rawDeletedMs = parseDate(asText(row.deleted_at))
          if (rawDeletedMs === null) throw new Error('deleted_at')
        }
        if (typeof row.send_id !== 'string') throw new Error('send')
        const sendText = row.send_id
        if (btrimSpaces(sendText) === '' || codePoints(sendText) > 120) {
          throw new Error('send')
        }
        sendId = sendText
      } catch {
        reject('invalid_fields')
        return
      }

      const hint = asText(row.record_key)
      const dataUidText = asText(rec['uid'])
      let key: string | null = null
      switch (kind) {
        case 'uid':
          if (!uid) key = null
          else if (dataUidText !== null && dataUidText !== uid) key = null
          else key = uid
          break
        case 'local_date': {
          const text = asText(rec['localDate'])
          key = validLocalDate(text) ? text : null
          break
        }
        case 'claim_key': {
          const text = asText(rec['claimKey'])
          key = text !== null && btrimSpaces(text) !== '' && codePoints(text) <= 120 ? text : null
          break
        }
        case 'singleton':
          key = '1'
          break
        case 'exercise_note': {
          const text = asText(rec['exerciseId'])
          key = text !== null && /^\d{1,9}$/.test(text) ? `ex:${text}` : null
          break
        }
        case 'meta_key': {
          const text = asText(rec['key'])
          key = text !== null && META_KEYS.has(text) ? text : null
          break
        }
        case 'supplement': {
          const seedKey = hint !== null && /^seed:[a-z0-9-]{1,60}$/.test(hint) ? hint : null
          if (seedKey !== null) key = seedKey
          else if (uid) key = uid
          else key = null
          break
        }
      }
      if (hint !== null && hint !== '' && hint !== key) key = null
      if (key === null) {
        reject('invalid_key')
        return
      }

      const mapKey = `${table}\u0000${key}`
      const clippedKey = `${mapKey}\u0000${sendId}`
      // D1: el recuerdo de un envío recortado se consulta siempre, antes de aplicar.
      if (clippedMap.has(clippedKey) || clippedStagedKeys.has(clippedKey)) {
        results.push({ index: i, status: 'stale' })
        return
      }

      const rowNow = this.tickNow()
      const clippedTs = Math.min(rawClientMs!, rowNow)
      const clippedDelAt = deleted ? Math.min(rawDeletedMs!, rowNow) : null
      const wasClipped = rawClientMs! > rowNow || (deleted && rawDeletedMs! > rowNow)
      const newMemoryEntry = (): ClippedSend => ({
        table,
        recordKey: key,
        sendId,
        rawClientUpdatedAt: rawClientMs!,
        rawDeletedAt: rawDeletedMs,
        appliedAt: rowNow,
      })
      const remember = (): number => {
        if (!wasClipped) return 0
        const entry = newMemoryEntry()
        newClipped.push(entry)
        clippedStagedKeys.add(clippedKey)
        return compactBytes(entry)
      }
      const memoryBytes = wasClipped ? compactBytes(newMemoryEntry()) : 0
      const extraRows = wasClipped ? 1 : 0

      const current = staged.get(mapKey)
      if (!current) {
        if (
          usedRows + 1 + extraRows > this.quotaRows ||
          usedBytes + compactBytes(rec) + memoryBytes > this.quotaBytes
        ) {
          throw new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
        }
        const record: StoredRecord = {
          table,
          recordKey: key,
          uid,
          data: JSON.parse(JSON.stringify(rec)) as Record<string, unknown>,
          deleted,
          deletedAt: clippedDelAt,
          clientUpdatedAt: clippedTs,
          serverUpdatedAt: rowNow,
          revision: ++this.revision,
          deviceId,
        }
        staged.set(mapKey, record)
        usedRows += 1
        usedBytes += compactBytes(rec)
        if (wasClipped) {
          remember()
          usedRows += 1
          usedBytes += memoryBytes
        }
        results.push({ index: i, status: 'applied' })
        return
      }
      const currentEff = current.deleted ? current.deletedAt! : current.clientUpdatedAt
      const effective = deleted ? clippedDelAt! : clippedTs
      const wins = effective > currentEff || (effective === currentEff && deleted && !current.deleted)
      if (!wins) {
        // D1/S7: un envío recortado que sale stale también se recuerda.
        if (wasClipped) {
          if (
            usedRows + 1 > this.quotaRows ||
            usedBytes + memoryBytes > this.quotaBytes
          ) {
            throw new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
          }
          remember()
          usedRows += 1
          usedBytes += memoryBytes
        }
        results.push({ index: i, status: 'stale' })
        return
      }
      const projected = usedBytes - compactBytes(current.data) + compactBytes(rec) + memoryBytes
      if (usedRows + extraRows > this.quotaRows || projected > this.quotaBytes) {
        throw new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
      }
      const updated: StoredRecord = {
        table,
        recordKey: key,
        uid,
        data: JSON.parse(JSON.stringify(rec)) as Record<string, unknown>,
        deleted,
        deletedAt: clippedDelAt,
        clientUpdatedAt: clippedTs,
        serverUpdatedAt: rowNow,
        revision: ++this.revision,
        deviceId,
      }
      staged.set(mapKey, updated)
      usedBytes = projected
      if (wasClipped) {
        remember()
        usedRows += 1
      }
      results.push({ index: i, status: 'applied' })
    })

    // Si el lote se rechaza por cuota a mitad, no se commitea nada (transacción SQL).
    this.users.set(userId.toLowerCase(), staged)
    for (const entry of newClipped) {
      const mapKey = `${entry.table}\u0000${entry.recordKey}\u0000${entry.sendId}`
      clippedMap.set(mapKey, entry)
    }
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
