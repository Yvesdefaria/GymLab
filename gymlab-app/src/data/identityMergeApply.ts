// Motor de identidad, Task 3: aplica el plan de domain/identityMerge en UNA transacción
// sobre la base destino. Con bloqueantes no escribe nada; si algo falla a mitad (o los
// conteos no cierran), la transacción aborta y el destino queda como estaba. Las filas
// conservan su `updatedAt` (son los mismos registros) y los PRs se reconstruyen.
// Fase 160 Ola 2 (07a D2/D10): el acceso a Dexie va por MaintenancePort.
import type { WorkoutSet } from '@/domain/types'
import type { TableName } from '@/domain/tableRegistry'
import { MERGED_TABLES, planIdentityMerge, type MergeCounts, type TableRows } from '@/domain/identityMerge'
import { rebuildPrsAndVolumes } from './migrations/rebuildPrsAndVolumes'
import type { MaintenancePort, MaintenanceTableName, RawRow } from '@/data/maintenance/port'
import { syncCaptureEnabled } from '@/data/sync/gate'

export type MergeOutcome =
  | { status: 'merged'; counts: Record<string, MergeCounts>; detached: number }
  | { status: 'blocked'; blockers: string[] }

export interface ApplyMergeOptions {
  // Solo para tests: permite inyectar una falla después de escribir una tabla.
  afterTableWritten?: (table: string) => void
}

const existingTables = (port: MaintenancePort, names: readonly string[]): TableName[] =>
  names.filter((name): name is TableName => port.tables.includes(name as TableName))

// Lee las tablas que fusiona el motor (p. ej. de la base anónima). Solo lectura.
export const readMergeSource = async (port: MaintenancePort): Promise<TableRows> => {
  const tables = existingTables(port, MERGED_TABLES)
  const rows: TableRows = {}
  await port.read(tables, async (tx) => {
    for (const name of tables) rows[name] = await tx.table(name).toArray()
  })
  return rows
}

export const applyIdentityMerge = async (
  target: MaintenancePort,
  source: TableRows,
  options: ApplyMergeOptions = {},
): Promise<MergeOutcome> => {
  const tables = existingTables(target, MERGED_TABLES)
  const syncEnabled = syncCaptureEnabled(target.dbName)
  const syncRestore = syncEnabled ? await import('@/data/sync/restoreDiff') : undefined
  const transactionTables: MaintenanceTableName[] = [...tables, 'prs']
  if (syncEnabled) transactionTables.push('syncOutbox', 'syncTombstones', 'syncState')
  let outcome: MergeOutcome | undefined
  await target.write(
    transactionTables,
    async (tx) => {
      const beforeSync = syncRestore ? await syncRestore.readSyncRestoreSnapshot(tx) : undefined
      const restoreEpoch = new Date().toISOString()
      const current: TableRows = {}
      const before: Record<string, number> = {}
      for (const name of tables) {
        current[name] = await tx.table(name).toArray()
        before[name] = current[name].length
      }
      const plan = planIdentityMerge(source, current)
      if (plan.blockers.length > 0) {
        outcome = { status: 'blocked', blockers: plan.blockers }
        return
      }
      // Primero los borrados (días e ítems de una rutina reemplazada), después las escrituras.
      for (const [name, keys] of Object.entries(plan.deletes)) {
        if (!tables.includes(name as TableName)) throw new Error(`La base destino no tiene la tabla ${name}`)
        await tx.table(name as TableName).bulkDelete(keys)
      }
      for (const [name, rows] of Object.entries(plan.writes)) {
        if (!tables.includes(name as TableName)) throw new Error(`La base destino no tiene la tabla ${name}`)
        await tx.table(name as TableName).bulkPut(rows as RawRow[])
        options.afterTableWritten?.(name)
      }
      // Conteos: cada tabla debe tener exactamente las previas + insertadas − borradas.
      for (const name of new Set([...Object.keys(plan.counts), ...Object.keys(plan.deletes)])) {
        const inserted = plan.counts[name]?.inserted ?? 0
        const deleted = plan.deletes[name]?.length ?? 0
        const after = await tx.table(name as TableName).count()
        if (after !== before[name] + inserted - deleted) {
          throw new Error(`Conteo inesperado en ${name}: ${after} ≠ ${before[name]} + ${inserted} − ${deleted}`)
        }
      }
      const sets = (await tx.table('workoutSets').toArray()) as unknown as WorkoutSet[]
      const { prs } = rebuildPrsAndVolumes(sets)
      await tx.table('prs').clear()
      if (prs.length > 0) await tx.table('prs').bulkAdd(prs as unknown as RawRow[])
      if (syncRestore && beforeSync) {
        const after = await syncRestore.readSyncRestoreSnapshot(tx)
        await syncRestore.enqueueRestoreSyncDiff(tx, beforeSync, after, restoreEpoch, {
          replaceAll: false,
        })
      }
      outcome = { status: 'merged', counts: plan.counts, detached: plan.detached }
    },
    // Mismos registros de otra base: conservan su `updatedAt` (C5/C7).
    { restore: true },
  )
  if (!outcome) throw new Error('La fusión terminó sin resultado')
  return outcome
}
