// Propósito: árbitro independiente del modelo de convergencia: registra solo los envíos que el servidor aceptó (`applied`) y calcula el estado esperado con la tabla de decisión padre→hijo (sin comparar teléfono contra teléfono); imprime la semilla en el fallo.
// Cubre: F150 U5 T4b (S2, S8, S9, L7–L8, diseño §4.4) · Ejecutar: helper de tests de sincronizacion
import type { SyncPushResponse, SyncPushRow } from '@/domain/sync'
import type { SyncPullRow } from '@/domain/syncPull'
import { normalizeSyncTimestamp } from '@/domain/syncTimestamps'

type Row = Record<string, unknown>

interface ExpectedRow {
  table: string
  key: string
  data: Row
  ts: string
}

interface ServerLike {
  push(userId: string, rows: SyncPushRow[]): Promise<SyncPushResponse>
  pull(userId: string, cursors: Record<string, number>, limit: number): Promise<SyncPullRow[]>
}

// Evidencia de que el reloj del servidor retrocedió: una revisión mayor (más nueva)
// quedó guardada con un `server_updated_at` anterior a una revisión menor. Con el
// reloj sano (y el lock por usuario del SQL) no puede pasar; cuando pasa, el recorte
// de reloj de `sync_push` rechaza escrituras legítimas por «más viejas» y la
// divergencia que sigue es del entorno, no del modelo.
export interface ServerClockRegression {
  userId: string
  previousRevision: number
  previousServerUpdatedAt: string
  revision: number
  serverUpdatedAt: string
  backMs: number
}

const EXERCISE_SLUGS: Record<string, string> = { '5': 'press-banca', '7': 'sentadilla' }

const tsCompare = (a: string, b: string): number => Date.parse(a) - Date.parse(b)

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const relationFromAlive = (
  table: string,
  data: Row,
): { parentTable: string; parentKey: string } | undefined => {
  if (table === 'workoutSets' || table === 'sessionJournals') {
    return typeof data.workoutUid === 'string' && data.workoutUid !== ''
      ? { parentTable: 'workouts', parentKey: data.workoutUid }
      : undefined
  }
  if (table === 'routineDays') {
    return typeof data.routineUid === 'string' && data.routineUid !== ''
      ? { parentTable: 'routines', parentKey: data.routineUid }
      : undefined
  }
  if (table === 'routineItems') {
    return typeof data.routineDayUid === 'string' && data.routineDayUid !== ''
      ? { parentTable: 'routineDays', parentKey: data.routineDayUid }
      : undefined
  }
  if (table === 'activeProgram') {
    return typeof data.routineUid === 'string' && data.routineUid !== ''
      ? { parentTable: 'routines', parentKey: data.routineUid }
      : undefined
  }
  return undefined
}

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Row
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

const exRef = (slug: unknown, id: unknown): string =>
  typeof slug === 'string' && slug !== ''
    ? `ex:${slug}`
    : `ex:${String(id ?? '?')}`

const normalizeExpectedRow = (
  table: string,
  key: string,
  raw: Row,
  expectedAlive: Map<string, ExpectedRow>,
): Row => {
  const out: Row = clone(raw)
  delete out.id
  delete out.exerciseSlug
  delete out.snapshotExerciseSlugs
  const kind =
    table === 'profile' || table === 'activeProgram' || table === 'exerciseNotes' || table === 'meta'
      ? 'other'
      : table === 'bodyWeight' || table === 'bodyMeasurements' || table === 'skinfolds' || table === 'dailySteps'
        ? 'local_date'
        : table === 'achievementClaims'
          ? 'claim_key'
          : table === 'supplements'
            ? 'seed'
            : 'uid'
  if (kind !== 'uid') delete out.uid
  delete out.routineLinkUid
  delete out.routineDayLinkUid
  if (table === 'profile') {
    delete out.uid
    delete out.userId
  }
  if (table === 'supplements' && key.startsWith('seed:')) delete out.uid
  switch (table) {
    case 'routineDays': {
      const uid = raw.routineUid
      if (typeof uid === 'string' && uid !== '') out.routineRef = `routine:${uid}`
      else if (typeof raw.routineSlug === 'string') out.routineRef = `catalog:${raw.routineSlug}`
      delete out.routineUid
      delete out.routineSlug
      break
    }
    case 'routineItems': {
      if (typeof raw.routineDayUid === 'string' && raw.routineDayUid !== '') {
        out.routineDayRef = `day:${raw.routineDayUid}`
      } else if (typeof raw.routineSlug === 'string' && typeof raw.dayIndex === 'number') {
        out.routineDayRef = `catalogDay:catalog:${raw.routineSlug}:${String(raw.dayIndex)}`
      }
      out.exerciseRef = exRef(raw.exerciseSlug, raw.exerciseId)
      delete out.routineDayUid
      delete out.routineSlug
      delete out.dayIndex
      delete out.exerciseId
      break
    }
    case 'workouts': {
      const routine =
        typeof raw.routineUid === 'string' && raw.routineUid !== ''
          ? expectedAlive.get(`routines\u0000${raw.routineUid}`)
          : undefined
      if (typeof raw.routineUid === 'string' && raw.routineUid !== '') {
        out.routineRef = routine ? `routine:${raw.routineUid}` : null
      } else if (typeof raw.routineSlug === 'string' && raw.routineSlug !== '') {
        out.routineRef = `catalog:${raw.routineSlug}`
      } else {
        out.routineRef = null
      }
      if (typeof raw.routineDayUid === 'string' && raw.routineDayUid !== '') {
        const day = expectedAlive.get(`routineDays\u0000${raw.routineDayUid}`)
        out.routineDayRef = day ? `day:${raw.routineDayUid}` : null
      } else if (typeof raw.routineSlug === 'string' && typeof raw.dayIndex === 'number') {
        out.routineDayRef = `catalogDay:catalog:${raw.routineSlug}:${String(raw.dayIndex)}`
      } else {
        out.routineDayRef = null
      }
      delete out.routineUid
      delete out.routineDayUid
      delete out.routineId
      delete out.routineDayId
      const slugs = raw.snapshotExerciseSlugs
      for (const snapshotKey of ['muscleSnapshot', 'planSnapshot'] as const) {
        const snap = out[snapshotKey]
        if (!snap || typeof snap !== 'object' || Array.isArray(snap)) continue
        const normalized: Row = {}
        for (const [exerciseKey, value] of Object.entries(snap as Row)) {
          const slug =
            slugs && typeof slugs === 'object' && !Array.isArray(slugs)
              ? (slugs as Row)[exerciseKey]
              : undefined
          const resolved =
            typeof slug === 'string' && slug !== ''
              ? slug
              : EXERCISE_SLUGS[String(exerciseKey)]
          const targetKey = resolved ? `ex:${resolved}` : `ex:${exerciseKey}`
          normalized[targetKey] = value
        }
        out[snapshotKey] = normalized
      }
      break
    }
    case 'workoutSets': {
      out.workoutRef = typeof raw.workoutUid === 'string' ? `workout:${raw.workoutUid}` : null
      out.exerciseRef = exRef(raw.exerciseSlug, raw.exerciseId)
      delete out.workoutUid
      delete out.exerciseId
      break
    }
    case 'sessionJournals': {
      out.workoutRef = typeof raw.workoutUid === 'string' ? `workout:${raw.workoutUid}` : null
      delete out.workoutUid
      break
    }
    case 'mealEntries': {
      const items = Array.isArray(raw.items) ? (raw.items as Row[]) : []
      out.items = items.map((item) => {
        const copy: Row = { ...item }
        delete copy.foodId
        return copy
      })
      break
    }
    case 'activeProgram': {
      if (typeof raw.routineUid === 'string' && raw.routineUid !== '') {
        const routine = expectedAlive.get(`routines\u0000${raw.routineUid}`)
        out.routineRef = routine ? `routine:${raw.routineUid}` : null
        delete out.routineUid
      } else if (typeof raw.routineSlug === 'string' && raw.routineSlug !== '') {
        out.routineRef = `catalog:${raw.routineSlug}`
      }
      delete out.routineId
      break
    }
    case 'exerciseNotes': {
      out.exerciseRef = exRef(raw.exerciseSlug, raw.exerciseId)
      delete out.exerciseId
      break
    }
    case 'periodizationPlans':
      delete out.isActive
      break
    default:
      break
  }
  return out
}

interface ServerVersion {
  table: string
  key: string
  uid?: string
  deleted: boolean
  ts: string
  data: Row
}

interface OracleRecord {
  table: string
  key: string
  uid?: string
  current: ServerVersion
  lastAlive?: Row
  relation?: { parentTable: string; parentKey: string }
  pullRevision?: number
}

export class ConvergenceLedger {
  private readonly records = new Map<string, OracleRecord>()
  private readonly serverClockHighWater = new Map<
    string,
    { revision: number; serverUpdatedAt: string; serverUpdatedAtMs: number }
  >()
  private readonly clockRegressionsFound: ServerClockRegression[] = []

  clockRegressions(): ServerClockRegression[] {
    return [...this.clockRegressionsFound]
  }

  private recordPullRows(userId: string, rows: SyncPullRow[]): void {
    if (!Array.isArray(rows)) return
    const user = userId.toLowerCase()
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const high = this.serverClockHighWater.get(user)
      const revision = Number(row.revision)
      if (!Number.isFinite(revision) || revision <= 0) continue
      const serverUpdatedAt = typeof row.server_updated_at === 'string' ? row.server_updated_at : null
      if (!serverUpdatedAt) continue
      const serverUpdatedAtMs = Date.parse(serverUpdatedAt)
      if (!Number.isFinite(serverUpdatedAtMs)) continue
      if (!high) {
        this.serverClockHighWater.set(user, { revision, serverUpdatedAt, serverUpdatedAtMs })
        continue
      }
      if (revision <= high.revision) continue
      if (serverUpdatedAtMs < high.serverUpdatedAtMs) {
        this.clockRegressionsFound.push({
          userId: user,
          previousRevision: high.revision,
          previousServerUpdatedAt: high.serverUpdatedAt,
          revision,
          serverUpdatedAt,
          backMs: high.serverUpdatedAtMs - serverUpdatedAtMs,
        })
      }
      this.serverClockHighWater.set(user, { revision, serverUpdatedAt, serverUpdatedAtMs })
    }
    // F150 T4h (S10): la única hora válida de una fila es la efectiva del servidor
    // (client_updated_at de la fila viva, deleted_at del tombstone), no el updatedAt
    // crudo que viajaba en data. El ledger aprende esa hora de las filas bajadas.
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const table = row.table_name
      const key = row.record_key
      if (typeof table !== 'string' || typeof key !== 'string') continue
      const record = this.records.get(this.idOf(table, key))
      if (!record) continue
      const revision = Number(row.revision)
      if (!Number.isFinite(revision) || revision <= 0) continue
      if (record.pullRevision !== undefined && revision < record.pullRevision) continue
      const deleted = row.deleted === true
      const rawEffective = deleted ? row.deleted_at : row.client_updated_at
      if (typeof rawEffective !== 'string') continue
      // El teléfono normaliza la hora efectiva del servidor a UTC con Z (L9).
      const effective = normalizeSyncTimestamp(rawEffective)
      record.pullRevision = revision
      if (deleted) {
        if (record.current.deleted) record.current.ts = effective
        continue
      }
      if (record.current.deleted) continue
      record.current.ts = effective
      record.current.data = { ...record.current.data, updatedAt: effective }
      if (record.lastAlive) record.lastAlive = { ...record.lastAlive, updatedAt: effective }
    }
  }

  private idOf(table: string, key: string): string {
    return `${table}\u0000${key}`
  }

  observe(server: ServerLike): ServerLike {
    return {
      push: async (userId, rows) => {
        const snapshot = clone(rows)
        const response = await server.push(userId, rows)
        this.recordPush(snapshot, response)
        return response
      },
      pull: async (userId, cursors, limit) => {
        const rows = await server.pull(userId, cursors, limit)
        this.recordPullRows(userId, rows)
        return rows
      },
    }
  }

  private recordPush(rows: SyncPushRow[], response: SyncPushResponse): void {
    if (!response || !Array.isArray(response.results)) return
    for (const result of response.results) {
      if (result.status !== 'applied') continue
      const row = rows[result.index - 1]
      if (!row) continue
      const table = row.table
      const key = row.record_key ?? ''
      if (!key) continue
      const id = this.idOf(table, key)
      const deleted = row.deleted === true
      const data = clone(row.data ?? {})
      const rawUpdatedAt = typeof data.updatedAt === 'string' ? data.updatedAt : undefined
      const rawTs = deleted
        ? (row.deleted_at ?? row.client_updated_at)
        : (rawUpdatedAt ?? row.client_updated_at)
      const ts = typeof rawTs === 'string' ? normalizeSyncTimestamp(rawTs) : rawTs
      const version: ServerVersion = {
        table,
        key,
        ...(typeof row.uid === 'string' ? { uid: row.uid } : {}),
        deleted,
        ts,
        data,
      }
      let record = this.records.get(id)
      if (!record) {
        record = { table, key, current: version }
        this.records.set(id, record)
      }
      if (typeof row.uid === 'string') record.uid = row.uid
      if (!deleted) {
        record.current = version
        record.lastAlive = data
        const rel = relationFromAlive(table, data)
        if (rel) record.relation = rel
      } else {
        record.current = version
      }
    }
  }

  expectedProjection(): Record<string, unknown[]> {
    interface Resolved {
      table: string
      key: string
      alive: boolean
      aliveTime?: string
      data?: Row
    }
    const childrenOf = new Map<string, string[]>()
    for (const [id, record] of this.records) {
      if (!record.relation) continue
      const parentId = this.idOf(record.relation.parentTable, record.relation.parentKey)
      const list = childrenOf.get(parentId)
      if (list) list.push(id)
      else childrenOf.set(parentId, [id])
    }
    const resolvedMap = new Map<string, Resolved>()
    const visiting = new Set<string>()
    const compute = (id: string): Resolved | null => {
      if (resolvedMap.has(id)) return resolvedMap.get(id)!
      if (visiting.has(id)) return null
      visiting.add(id)
      const record = this.records.get(id)
      if (!record) {
        visiting.delete(id)
        return null
      }
      let bestChild: string | undefined
      for (const childId of childrenOf.get(id) ?? []) {
        const child = compute(childId)
        if (!child || !child.alive || !child.aliveTime) continue
        bestChild = bestChild
          ? tsCompare(child.aliveTime, bestChild) >= 0
            ? child.aliveTime
            : bestChild
          : child.aliveTime
      }
      const ownAlive = !record.current.deleted
      const ownTs = record.current.ts
      let result: Resolved
      if (ownAlive) {
        const aliveTime = bestChild && tsCompare(bestChild, ownTs) > 0 ? bestChild : ownTs
        result = {
          table: record.table,
          key: record.key,
          alive: true,
          aliveTime,
          data: clone(record.current.data),
        }
      } else if (bestChild && tsCompare(bestChild, ownTs) > 0) {
        const data = clone(record.lastAlive ?? {})
        data.updatedAt = bestChild
        result = {
          table: record.table,
          key: record.key,
          alive: true,
          aliveTime: bestChild,
          data,
        }
      } else {
        result = { table: record.table, key: record.key, alive: false }
      }
      resolvedMap.set(id, result)
      visiting.delete(id)
      return result
    }
    for (const id of this.records.keys()) compute(id)

    const parentOf = (id: string): string | undefined => {
      const rel = this.records.get(id)?.relation
      return rel ? this.idOf(rel.parentTable, rel.parentKey) : undefined
    }
    const isVisible = (id: string): boolean => {
      let current: string | undefined = id
      const seen = new Set<string>()
      while (current) {
        if (seen.has(current)) return false
        seen.add(current)
        const node = resolvedMap.get(current)
        if (!node || !node.alive || !node.data) return false
        const next = parentOf(current)
        if (next && !this.records.has(next)) return false
        current = next
      }
      return true
    }
    const visibleMap = new Map<string, ExpectedRow>()
    for (const [id, node] of resolvedMap) {
      if (!node.alive || !node.data) continue
      if (!isVisible(id)) continue
      visibleMap.set(id, {
        table: node.table,
        key: node.key,
        data: node.data,
        ts: node.aliveTime ?? '',
      })
    }

    const projection: Record<string, unknown[]> = {}
    const order = [
      'routines',
      'routineDays',
      'routineItems',
      'workouts',
      'workoutSets',
      'bodyWeight',
      'profile',
      'bodyMeasurements',
      'skinfolds',
      'dailySteps',
      'mealEntries',
      'foods',
      'sessionJournals',
      'benchmarkResults',
      'periodizationPlans',
      'workoutTemplates',
      'supplements',
      'achievementClaims',
      'activeProgram',
      'exerciseNotes',
      'meta',
    ]
    for (const table of order) {
      const rows = [...visibleMap.values()]
        .filter((row) => row.table === table)
        .map((row) => normalizeExpectedRow(table, row.key, row.data, visibleMap))
      projection[table] = rows
        .map((row) => stableStringify(row))
        .sort()
        .map((text) => JSON.parse(text) as unknown)
    }
    return projection
  }

  assertMatches(seed: number, deviceId: string, actual: Record<string, unknown[]>): void {
    const expected = this.expectedProjection()
    for (const table of Object.keys(expected)) {
      const left = expected[table] ?? []
      const right = actual[table] ?? []
      if (JSON.stringify(left) !== JSON.stringify(right)) {
        throw new Error(
          `[convergence] seed=${seed} ledger distinto en ${table} dispositivo=${deviceId}\n` +
            `ledger=${JSON.stringify(left).slice(0, 1200)}\n` +
            `telefono=${JSON.stringify(right).slice(0, 1200)}`,
        )
      }
    }
  }
}
