// Propósito: árbitro independiente del modelo de convergencia: registra solo los envíos que el servidor aceptó (`applied`) y calcula el estado esperado con la tabla de decisión padre→hijo (sin comparar teléfono contra teléfono); imprime la semilla en el fallo.
// Cubre: F150 U5 T4b (S2, S8, S9, L7–L8, diseño §4.4) · Ejecutar: helper de tests de sincronizacion
import type { SyncPushResponse, SyncPushRow } from '@/domain/sync'
import type { SyncPullRow } from '@/domain/syncPull'

type Row = Record<string, unknown>

interface AcceptedVersion {
  seq: number
  table: string
  key: string
  uid?: string
  data: Row
  deleted: boolean
  cascade: boolean
  ts: string
}

interface LedgerRecord {
  table: string
  key: string
  uid?: string
  alive?: { data: Row; ts: string; seq: number }
  explicitDelTs?: string
  cascadeDelTs?: string
  observedExplicitDelTs?: string
  last?: { deleted: boolean; cascade: boolean; ts: string; seq: number }
  relation?: { parentTable: string; parentKey: string }
}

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

const EXERCISE_SLUGS: Record<string, string> = { '5': 'press-banca', '7': 'sentadilla' }

const tsCompare = (a: string, b: string): number => Date.parse(a) - Date.parse(b)

const maxTs = (a: string | undefined, b: string | undefined): string | undefined =>
  !a ? b : !b ? a : (tsCompare(a, b) >= 0 ? a : b)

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

export class ConvergenceLedger {
  private readonly records = new Map<string, LedgerRecord>()
  private seq = 0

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
        for (const row of rows) {
          if (!row.deleted) continue
          const id = this.idOf(row.table_name, row.record_key)
          const record = this.records.get(id)
          if (!record) continue
          const effective = row.deleted_at ?? row.client_updated_at ?? ''
          if (row.data && (row.data as Row).deletedByParent === true) {
            // La cascada no cuenta como borrado explícito del hijo.
            continue
          }
          if (!record.observedExplicitDelTs || tsCompare(effective, record.observedExplicitDelTs) >= 0) {
            record.observedExplicitDelTs = effective
          }
        }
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
      this.applyAccepted({
        seq: ++this.seq,
        table: row.table,
        key: row.record_key ?? '',
        uid: row.uid,
        data: clone(row.data ?? {}),
        deleted: row.deleted === true,
        cascade: row.deleted === true && row.data?.deletedByParent === true,
        ts: row.deleted ? (row.deleted_at ?? row.client_updated_at) : row.client_updated_at,
      })
    }
  }

  private applyAccepted(version: AcceptedVersion): void {
    const id = this.idOf(version.table, version.key)
    let record = this.records.get(id)
    if (!record) {
      record = { table: version.table, key: version.key }
      this.records.set(id, record)
    }
    if (version.uid) record.uid = version.uid
    record.last = {
      deleted: version.deleted,
      cascade: version.cascade,
      ts: version.ts,
      seq: version.seq,
    }
    if (!version.deleted) {
      // Un envío `applied` es la versión vigente del servidor (aunque su hora
      // cruda venga recortada o el reloj haya retrocedido).
      const rawUpdatedAt = version.data.updatedAt
      const dataTs = typeof rawUpdatedAt === 'string' ? rawUpdatedAt : version.ts
      record.alive = { data: version.data, ts: dataTs, seq: version.seq }
      const rel = relationFromAlive(version.table, version.data)
      if (rel) record.relation = rel
    } else if (version.cascade) {
      record.cascadeDelTs = version.ts
    } else {
      record.explicitDelTs = version.ts
    }
  }

  private descendantsAliveMax(id: string, childrenOf: Map<string, string[]>): string | undefined {
    let best: string | undefined
    for (const childId of childrenOf.get(id) ?? []) {
      const child = this.records.get(childId)
      if (child?.alive) best = maxTs(best, child.alive.ts)
      best = maxTs(best, this.descendantsAliveMax(childId, childrenOf))
    }
    return best
  }

  expectedProjection(): Record<string, unknown[]> {
    const childrenOf = new Map<string, string[]>()
    for (const [id, record] of this.records) {
      if (record.relation) {
        const parentId = this.idOf(record.relation.parentTable, record.relation.parentKey)
        const list = childrenOf.get(parentId) ?? []
        list.push(id)
        childrenOf.set(parentId, list)
      }
    }
    const expectedAlive = new Map<string, ExpectedRow>()
    const visiting = new Set<string>()
    const compute = (id: string): ExpectedRow | null => {
      if (expectedAlive.has(id)) return expectedAlive.get(id)!
      if (visiting.has(id)) return null
      visiting.add(id)
      const record = this.records.get(id)
      if (!record) {
        visiting.delete(id)
        return null
      }
      const ownAlive = record.alive
      const parentRel = record.relation
      if (!parentRel) {
        if (!ownAlive) {
          visiting.delete(id)
          return null
        }
        const last = record.last
        if (last && last.deleted) {
          const descMax = this.descendantsAliveMax(id, childrenOf)
          const deleteTs = record.observedExplicitDelTs ?? last.ts
          const correctionWins =
            Boolean(descMax) &&
            tsCompare(descMax as string, deleteTs) > 0
          if (!correctionWins) {
            visiting.delete(id)
            return null
          }
          const ts = descMax as string
          const data = clone(ownAlive.data)
          data.updatedAt = ts
          const row: ExpectedRow = { table: record.table, key: record.key, data, ts }
          expectedAlive.set(id, row)
          visiting.delete(id)
          return row
        }
        const ts = typeof ownAlive.data.updatedAt === 'string' ? ownAlive.data.updatedAt : ownAlive.ts
        const data = clone(ownAlive.data)
        const row: ExpectedRow = { table: record.table, key: record.key, data, ts }
        expectedAlive.set(id, row)
        visiting.delete(id)
        return row
      }
      // Hijo: si su última versión aplicada es un borrado explícito, queda borrado.
      if (!ownAlive) {
        visiting.delete(id)
        return null
      }
      if (record.last?.deleted && !record.last.cascade) {
        visiting.delete(id)
        return null
      }
      const parentId = this.idOf(parentRel.parentTable, parentRel.parentKey)
      const parentRow = compute(parentId)
      if (!parentRow) {
        visiting.delete(id)
        return null
      }
      // Un hijo sólo "cae" con el padre si hubo una cascada aplicada sobre él
      // (tombstone de cascada aceptado); un borrado del padre nunca observado no
      // toca al hijo en ningún teléfono.
      const fell =
        record.cascadeDelTs !== undefined &&
        tsCompare(record.cascadeDelTs, ownAlive.ts) >= 0
      const ts = fell
        ? parentRow.ts
        : (typeof ownAlive.data.updatedAt === 'string' ? ownAlive.data.updatedAt : ownAlive.ts)
      const data = clone(ownAlive.data)
      if (fell) data.updatedAt = ts
      const row: ExpectedRow = { table: record.table, key: record.key, data, ts }
      expectedAlive.set(id, row)
      visiting.delete(id)
      return row
    }

    for (const id of this.records.keys()) compute(id)

    const projection: Record<string, unknown[]> = {}
    const tables = new Set([...this.records.values()].map((record) => record.table))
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
      if (!tables.has(table)) {
        projection[table] = []
        continue
      }
      const rows = [...expectedAlive.values()]
        .filter((row) => row.table === table)
        .map((row) => normalizeExpectedRow(table, row.key, row.data, expectedAlive))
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
