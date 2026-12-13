// Motor de identidad, Task 3: aplica el plan de domain/identityMerge en UNA transacción
// sobre la base destino. Con bloqueantes no escribe nada; si algo falla a mitad (o los
// conteos no cierran), la transacción aborta y el destino queda como estaba. Las filas
// conservan su `updatedAt` (son los mismos registros) y los PRs se reconstruyen.
import type Dexie from 'dexie'
import type { WorkoutSet } from '@/domain/types'
import { MERGED_TABLES, planIdentityMerge, type MergeCounts, type TableRows } from '@/domain/identityMerge'
import { markRestoreTransaction } from './repositories/dexie/syncHooks'
import { rebuildPrsAndVolumes } from './migrations/rebuildPrsAndVolumes'

export type MergeOutcome =
  | { status: 'merged'; counts: Record<string, MergeCounts>; detached: number }
  | { status: 'blocked'; blockers: string[] }

export interface ApplyMergeOptions {
  // Solo para tests: permite inyectar una falla después de escribir una tabla.
  afterTableWritten?: (table: string) => void
}

const existingTables = (d: Dexie, names: readonly string[]): string[] =>
  names.filter((name) => d.tables.some((t) => t.name === name))

// Lee las tablas que fusiona el motor (p. ej. de la base anónima). Solo lectura.
export const readMergeSource = async (source: Dexie): Promise<TableRows> => {
  const tables = existingTables(source, MERGED_TABLES)
  const rows: TableRows = {}
  await source.transaction('r', tables, async () => {
    for (const name of tables) rows[name] = await source.table(name).toArray()
  })
  return rows
}

export const applyIdentityMerge = async (
  target: Dexie,
  source: TableRows,
  options: ApplyMergeOptions = {},
): Promise<MergeOutcome> => {
  const tables = existingTables(target, MERGED_TABLES)
  let outcome: MergeOutcome | undefined
  await target.transaction('rw', [...tables, 'prs'], async (tx) => {
    // Mismos registros de otra base: conservan su `updatedAt` (C5/C7).
    markRestoreTransaction(tx)
    const current: TableRows = {}
    const before: Record<string, number> = {}
    for (const name of tables) {
      current[name] = await target.table(name).toArray()
      before[name] = current[name].length
    }
    const plan = planIdentityMerge(source, current)
    if (plan.blockers.length > 0) {
      outcome = { status: 'blocked', blockers: plan.blockers }
      return
    }
    // Primero los borrados (días e ítems de una rutina reemplazada), después las escrituras.
    for (const [name, keys] of Object.entries(plan.deletes)) {
      if (!tables.includes(name)) throw new Error(`La base destino no tiene la tabla ${name}`)
      await target.table(name).bulkDelete(keys)
    }
    for (const [name, rows] of Object.entries(plan.writes)) {
      if (!tables.includes(name)) throw new Error(`La base destino no tiene la tabla ${name}`)
      await target.table(name).bulkPut(rows)
      options.afterTableWritten?.(name)
    }
    // Conteos: cada tabla debe tener exactamente las previas + insertadas − borradas.
    for (const name of new Set([...Object.keys(plan.counts), ...Object.keys(plan.deletes)])) {
      const inserted = plan.counts[name]?.inserted ?? 0
      const deleted = plan.deletes[name]?.length ?? 0
      const after = await target.table(name).count()
      if (after !== before[name] + inserted - deleted) {
        throw new Error(`Conteo inesperado en ${name}: ${after} ≠ ${before[name]} + ${inserted} − ${deleted}`)
      }
    }
    const sets = (await target.table('workoutSets').toArray()) as WorkoutSet[]
    const { prs } = rebuildPrsAndVolumes(sets)
    await target.table('prs').clear()
    if (prs.length > 0) await target.table('prs').bulkAdd(prs)
    outcome = { status: 'merged', counts: plan.counts, detached: plan.detached }
  })
  if (!outcome) throw new Error('La fusión terminó sin resultado')
  return outcome
}
