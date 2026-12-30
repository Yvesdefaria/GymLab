// F150 T4d (S10): la cascada se deduce, no se sube. Resolutor puro sobre el
// estado propio de cada registro (vivo/borrado con su hora) y su relación de
// padre: devuelve el conjunto visible, el apartado (hijo vivo con padre no
// visible) y a lo sumo un renacimiento por ancestro muerto, con la hora exacta
// del descendiente vivo más nuevo. Sin Dexie ni red.
import { compareSyncTimestamps } from './syncPull'

export interface SyncCascadeParent {
  tableName: string
  recordKey: string
}

export interface SyncCascadeRecord {
  tableName: string
  recordKey: string
  /** Estado propio vigente en el servidor (o deducido localmente). */
  deleted: boolean
  /** Hora efectiva: updatedAt si vive, deletedAt si está borrado. */
  timestamp: string
  parent?: SyncCascadeParent | null
}

export interface SyncCascadeRevival {
  tableName: string
  recordKey: string
  timestamp: string
}

export interface SyncCascadeResolution {
  visible: string[]
  parked: string[]
  revivals: SyncCascadeRevival[]
}

export const cascadeIdOf = (tableName: string, recordKey: string): string =>
  `${tableName}\u0000${recordKey}`

const newer = (left: string, right: string): boolean => compareSyncTimestamps(left, right) > 0

const laterTimestamp = (left: string, right: string): string =>
  compareSyncTimestamps(left, right) >= 0 ? left : right

interface ResolvedNode {
  id: string
  record: SyncCascadeRecord
  alive: boolean
  /** Hora efectiva viva de la rama (máximo propio + descendientes vivos). */
  aliveTime?: string
  revived: boolean
  parentId?: string
}

// Devuelve el estado resuelto de cada registro. Un registro borrado revive si
// algún hijo (o nieto) efectivamente vivo tiene una hora estrictamente mayor
// que su borrado; empate: gana el borrado. El renacimiento usa la hora exacta
// del descendiente vivo más nuevo (la misma para toda la cadena).
export const resolveSyncCascade = (
  records: readonly SyncCascadeRecord[],
): SyncCascadeResolution => {
  const byId = new Map<string, SyncCascadeRecord>()
  for (const input of records) {
    const id = cascadeIdOf(input.tableName, input.recordKey)
    const existing = byId.get(id)
    if (!existing) {
      byId.set(id, input)
      continue
    }
    const cmp = compareSyncTimestamps(input.timestamp, existing.timestamp)
    if (cmp > 0 || (cmp === 0 && input.deleted && !existing.deleted)) {
      byId.set(id, input)
    } else if (cmp === 0 && !input.deleted && existing.deleted) {
      // Empate: gana el borrado (C7).
    }
  }

  const childrenOf = new Map<string, string[]>()
  const parentOf = new Map<string, string>()
  for (const [id, record] of byId) {
    if (!record.parent) continue
    const parentId = cascadeIdOf(record.parent.tableName, record.parent.recordKey)
    // Un padre desconocido sigue siendo un padre ausente: el hijo no se ve.
    parentOf.set(id, parentId)
    const list = childrenOf.get(parentId)
    if (list) list.push(id)
    else childrenOf.set(parentId, [id])
  }

  const resolved = new Map<string, ResolvedNode>()
  const visiting = new Set<string>()

  const compute = (id: string): ResolvedNode | undefined => {
    const cached = resolved.get(id)
    if (cached) return cached
    if (visiting.has(id)) return undefined
    visiting.add(id)
    const record = byId.get(id)
    if (!record) {
      visiting.delete(id)
      return undefined
    }

    let bestChildAlive: string | undefined
    for (const childId of childrenOf.get(id) ?? []) {
      const child = compute(childId)
      if (!child || !child.alive || !child.aliveTime) continue
      bestChildAlive = bestChildAlive
        ? laterTimestamp(bestChildAlive, child.aliveTime)
        : child.aliveTime
    }

    let alive: boolean
    let aliveTime: string | undefined
    let revived = false
    if (!record.deleted) {
      alive = true
      aliveTime = bestChildAlive
        ? laterTimestamp(record.timestamp, bestChildAlive)
        : record.timestamp
    } else if (bestChildAlive && newer(bestChildAlive, record.timestamp)) {
      alive = true
      aliveTime = bestChildAlive
      revived = true
    } else {
      alive = false
    }

    const node: ResolvedNode = {
      id,
      record,
      alive,
      ...(aliveTime ? { aliveTime } : {}),
      revived,
      ...(parentOf.has(id) ? { parentId: parentOf.get(id) } : {}),
    }
    resolved.set(id, node)
    visiting.delete(id)
    return node
  }

  for (const id of byId.keys()) compute(id)

  const visible: string[] = []
  const parked: string[] = []
  const revivals: SyncCascadeRevival[] = []

  // Visibilidad: un registro se ve si él vive resuelto y toda su cadena de
  // ancestros vive resuelta (y existe). Si no, y él sigue vivo por su propia
  // versión, queda apartado.
  const isVisible = (id: string): boolean => {
    let current: string | undefined = id
    const seen = new Set<string>()
    while (current) {
      if (seen.has(current)) return false
      seen.add(current)
      const node = resolved.get(current)
      if (!node || !node.alive) return false
      current = node.parentId
    }
    return true
  }

  for (const [id, node] of resolved) {
    if (node.revived && node.aliveTime) {
      revivals.push({
        tableName: node.record.tableName,
        recordKey: node.record.recordKey,
        timestamp: node.aliveTime,
      })
    }
    if (isVisible(id)) visible.push(id)
    else if (node.alive) parked.push(id)
  }

  visible.sort()
  parked.sort()
  revivals.sort((a, b) => {
    const table = a.tableName.localeCompare(b.tableName)
    if (table !== 0) return table
    return a.recordKey.localeCompare(b.recordKey)
  })
  return { visible, parked, revivals }
}
