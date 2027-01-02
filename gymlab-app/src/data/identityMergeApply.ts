// Motor de identidad, Task 3: aplica el plan de domain/identityMerge en UNA transacción
// sobre la base destino. Con bloqueantes no escribe nada; si algo falla a mitad (o los
// conteos no cierran), la transacción aborta y el destino queda como estaba. Las filas
// conservan su `updatedAt` (son los mismos registros) y los PRs se reconstruyen.
// Fase 160 Ola 2 (07a D2/D10): el acceso a Dexie va por MaintenancePort.
import type { WorkoutSet } from '@/domain/types'
import type { TableName } from '@/domain/tableRegistry'
import { MERGED_TABLES, planIdentityMerge, type MergeCounts, type TableRows } from '@/domain/identityMerge'
import { recordIdentity } from '@/domain/recordIdentity'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import { META_LINK_POLICY, effectiveClientUpdatedAt } from '@/domain/legacyLink'
import type { MetaKey } from '@/domain/metaKeys'
import { tombstoneIdentityData } from '@/domain/sync'
import { rebuildPrsAndVolumes } from './migrations/rebuildPrsAndVolumes'
import type { MaintenancePort, MaintenanceTableName, RawRow } from '@/data/maintenance/port'
import { syncCaptureEnabled } from '@/data/sync/gate'

export interface MergeSyncChange {
  tableName: TableName
  recordKey: string
  uid?: string
  clientUpdatedAt?: string
  deleted?: boolean
  data?: Record<string, unknown>
}

export type MergeOutcome =
  | {
      status: 'merged'
      counts: Record<string, MergeCounts>
      detached: number
      syncChanges?: MergeSyncChange[]
    }
  | { status: 'blocked'; blockers: string[] }

export interface ApplyMergeOptions {
  // Solo para tests: permite inyectar una falla después de escribir una tabla.
  afterTableWritten?: (table: string) => void
  // F150 U7: el vínculo encola él mismo con la hora original de cada fila.
  skipSyncEnqueue?: boolean
  // F150 U7 (cuenta vacía en servidor): planifica como si estas tablas del
  // destino no tuvieran filas (p. ej. el perfil por defecto recién sembrado).
  treatTargetEmpty?: readonly string[]
  // Devuelve las identidades escritas/borradas para encolarlas en la primera subida.
  collectSyncChanges?: boolean
  // F150 U7: una fila sin `updatedAt` válido recibe la época de caída (createdAt,
  // día, época) en vez de «ahora», para no ganar por reloj al subir.
  normalizeMissingUpdatedAt?: boolean
  // F150 U7: guarda el plan de subida en syncState dentro de la misma transacción
  // (si la app se cierra después, el paso de subida no pierde qué escrituras hubo).
  persistSyncPlanKey?: string
  // F150 U7 T4b (S14): barrera del punto sin retorno, en la MISMA transacción que la
  // unión: copia la `meta` de dispositivo, comprueba que cada fila de la fuente está
  // en el destino y que las relaciones no se rompen, y persiste (o amplía) el plan
  // de subida con el id del intento. Si algo no cuadra, lanza y se deshace todo.
  legacyLinkBarrier?: {
    attemptId: string
    appendPlan?: boolean
    copyDeviceMeta?: boolean
  }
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
  const syncRestore =
    syncEnabled && !options.skipSyncEnqueue
      ? await import('@/data/sync/restoreDiff')
      : undefined
  const transactionTables: MaintenanceTableName[] = [...tables, 'prs']
  if (syncEnabled || options.persistSyncPlanKey) transactionTables.push('syncOutbox', 'syncTombstones', 'syncState')
  let outcome: MergeOutcome | undefined
  let acceptableOutcome: MergeOutcome | undefined
  await target.write(
    transactionTables,
    async (tx) => {
      const beforeSync = syncRestore ? await syncRestore.readSyncRestoreSnapshot(tx) : undefined
      const restoreEpoch = new Date().toISOString()
      const current: TableRows = {}
      const before: Record<string, number> = {}
      const emptyTargets = new Set(options.treatTargetEmpty ?? [])
      for (const name of tables) {
        current[name] = emptyTargets.has(name) ? [] : await tx.table(name).toArray()
        before[name] = current[name].length
      }
      const plan = planIdentityMerge(source, current)
      if (plan.blockers.length > 0) {
        outcome = { status: 'blocked', blockers: plan.blockers }
        return
      }
      const syncChanges = new Map<string, MergeSyncChange>()
      // Primero los borrados (días e ítems de una rutina reemplazada), después las escrituras.
      for (const [name, keys] of Object.entries(plan.deletes)) {
        if (!tables.includes(name as TableName)) throw new Error(`La base destino no tiene la tabla ${name}`)
        if (options.collectSyncChanges) {
          for (const key of keys) {
            const row = await tx.table(name as TableName).get(key)
            if (!row) continue
            const recordKey = recordIdentity(name, row)
            if (!recordKey) continue
            syncChanges.set(`${name}\u0000${recordKey}`, {
              tableName: name as TableName,
              recordKey,
              ...(typeof row.uid === 'string' && row.uid !== '' ? { uid: row.uid } : {}),
              clientUpdatedAt: effectiveClientUpdatedAt(row),
              deleted: true,
              data: tombstoneIdentityData(name, row),
            })
          }
        }
        await tx.table(name as TableName).bulkDelete(keys)
      }
      for (const [name, rows] of Object.entries(plan.writes)) {
        if (!tables.includes(name as TableName)) throw new Error(`La base destino no tiene la tabla ${name}`)
        const writeRows = options.normalizeMissingUpdatedAt
          ? rows.map((row) => {
              const updated = row.updatedAt
              if (
                typeof updated === 'string' &&
                updated.trim() !== '' &&
                Number.isFinite(Date.parse(updated))
              ) {
                return row
              }
              return { ...row, updatedAt: effectiveClientUpdatedAt(row) }
            })
          : rows
        await tx.table(name as TableName).bulkPut(writeRows as RawRow[])
        if (options.collectSyncChanges) {
          for (const row of writeRows) {
            const recordKey = recordIdentity(name, row)
            if (!recordKey) continue
            syncChanges.set(`${name}\u0000${recordKey}`, {
              tableName: name as TableName,
              recordKey,
              ...(typeof row.uid === 'string' && row.uid !== '' ? { uid: row.uid } : {}),
              clientUpdatedAt: effectiveClientUpdatedAt(row),
            })
          }
        }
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
      const barrier = options.legacyLinkBarrier
      if (barrier) {
        // El perfil de la cuenta puede tener un `userId` local (lo crea el seed y el
        // pull no lo trae): si el perfil unido no lo trae, se conserva el del destino
        // para que `profileRepo.ensure` no reescriba el perfil al abrir la cuenta.
        if (tables.includes('profile')) {
          const beforeProfile = (current.profile ?? [])[0] as RawRow | undefined
          const mergedProfile = (await tx.table('profile').get(1)) as RawRow | undefined
          const priorUserId = beforeProfile?.userId
          if (
            mergedProfile &&
            typeof priorUserId === 'string' &&
            priorUserId !== '' &&
            (typeof mergedProfile.userId !== 'string' || mergedProfile.userId === '')
          ) {
            await tx.table('profile').put({ ...mergedProfile, userId: priorUserId })
          }
        }
        if (barrier.copyDeviceMeta) {
          const sourceMeta = (source.meta ?? []) as RawRow[]
          const metaRows = (await tx.table('meta').toArray()) as RawRow[]
          const present = new Set(metaRows.map((row) => row.key))
          const copied: RawRow[] = []
          for (const row of sourceMeta) {
            const key = row.key
            if (typeof key !== 'string') continue
            if (META_LINK_POLICY[key as MetaKey] !== 'copied') continue
            if (present.has(key)) continue
            present.add(key)
            copied.push(row)
          }
          if (copied.length > 0) await tx.table('meta').bulkPut(copied)
        }
        // Cada registro de la fuente que la unión debe llevar tiene que estar en la
        // cuenta (por identidad). El catálogo sembrado (rutinas/días semilla) queda
        // fuera por política: se reconstruye.
        const seedRoutineIds = new Set(
          ((source.routines ?? []) as RawRow[])
            .filter((r) => !r.isCustom && (typeof r.id === 'number' ? r.id : 0) < CUSTOM_ID_BASE)
            .map((r) => r.id),
        )
        const seedDayIds = new Set(
          ((source.routineDays ?? []) as RawRow[])
            .filter((d) => seedRoutineIds.has(d.routineId))
            .map((d) => d.id),
        )
        for (const name of tables) {
          const srcRows = ((source[name] ?? []) as RawRow[]).filter((row) => {
            if (name === 'routines' && seedRoutineIds.has(row.id)) return false
            if (name === 'routineDays' && seedDayIds.has(row.id)) return false
            if (name === 'routineItems' && seedDayIds.has(row.routineDayId)) return false
            if (name === 'meta' && META_LINK_POLICY[String(row.key) as MetaKey] !== 'moved') return false
            return true
          })
          if (srcRows.length === 0) continue
          const targetRows = (await tx.table(name).toArray()) as RawRow[]
          const ids = new Set<string>()
          for (const row of targetRows) {
            const id = recordIdentity(name, row)
            if (id) ids.add(id)
          }
          for (const row of srcRows) {
            const id = recordIdentity(name, row)
            if (!id) continue
            if (!ids.has(id)) throw new Error(`legacy-link-identity-missing:${name}:${id}`)
          }
        }
        // Relaciones: series→entrenos, días→rutinas, ítems→días, diarios→entrenos.
        const rowsOf = async (table: string): Promise<RawRow[]> =>
          (await tx.table(table as TableName).toArray()) as RawRow[]
        const [workouts, routineDays, routines, setsRows, items, journals] = await Promise.all([
          rowsOf('workouts'),
          rowsOf('routineDays'),
          rowsOf('routines'),
          rowsOf('workoutSets'),
          rowsOf('routineItems'),
          rowsOf('sessionJournals'),
        ])
        const routineIds = new Set(routines.map((row) => row.id))
        const dayIds = new Set(routineDays.map((row) => row.id))
        const workoutIds = new Set(workouts.map((row) => row.id))
        for (const row of workouts) {
          if (row.routineId !== null && row.routineId !== undefined && !routineIds.has(row.routineId)) {
            throw new Error('legacy-link-relation:workout-routine')
          }
          if (row.routineDayId !== null && row.routineDayId !== undefined && !dayIds.has(row.routineDayId)) {
            throw new Error('legacy-link-relation:workout-day')
          }
        }
        for (const row of routineDays) {
          if (!routineIds.has(row.routineId)) throw new Error('legacy-link-relation:day-routine')
        }
        for (const row of setsRows) {
          if (!workoutIds.has(row.workoutId)) throw new Error('legacy-link-relation:set-workout')
        }
        for (const row of items) {
          if (!dayIds.has(row.routineDayId)) throw new Error('legacy-link-relation:item-day')
        }
        for (const row of journals) {
          if (!workoutIds.has(row.workoutId)) throw new Error('legacy-link-relation:journal-workout')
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
      const expectedCounts: Record<string, number> = {}
      for (const name of tables) expectedCounts[name] = await tx.table(name).count()
      acceptableOutcome = {
        status: 'merged',
        counts: plan.counts,
        detached: plan.detached,
        ...(options.collectSyncChanges ? { syncChanges: [...syncChanges.values()] } : {}),
      }
      if (options.persistSyncPlanKey) {
        let written = 0
        let deleted = 0
        for (const counts of Object.values(plan.counts)) written += counts.inserted + counts.replaced
        for (const keys of Object.values(plan.deletes)) deleted += keys.length
        const attemptId = options.legacyLinkBarrier?.attemptId
        let changes = [...syncChanges.values()]
        let expected = expectedCounts
        let totalWritten = written
        let totalDeleted = deleted
        let detached = plan.detached
        if (options.legacyLinkBarrier?.appendPlan && attemptId) {
          const existingRow = (await tx.table('syncState').get(options.persistSyncPlanKey)) as
            | { legacyLinkUploadPlan?: { attemptId?: string; changes?: unknown[]; expectedCounts?: Record<string, number>; written?: number; deleted?: number; detached?: number } }
            | undefined
          const existing = existingRow?.legacyLinkUploadPlan
          if (existing && existing.attemptId === attemptId) {
            const merged = new Map<string, unknown>()
            for (const change of existing.changes ?? []) {
              const c = change as { tableName?: string; recordKey?: string }
              merged.set(`${String(c.tableName)}\u0000${String(c.recordKey)}`, change)
            }
            for (const change of changes) {
              merged.set(`${change.tableName}\u0000${change.recordKey}`, change)
            }
            changes = [...merged.values()] as typeof changes
            expected = { ...(existing.expectedCounts ?? {}), ...expectedCounts }
            totalWritten = (existing.written ?? 0) + written
            totalDeleted = (existing.deleted ?? 0) + deleted
            detached = Math.max(existing.detached ?? 0, plan.detached)
          }
        }
        await tx.table('syncState').put({
          key: options.persistSyncPlanKey,
          legacyLinkUploadPlan: {
            ...(attemptId ? { attemptId } : {}),
            changes,
            expectedCounts: expected,
            written: totalWritten,
            deleted: totalDeleted,
            ...(detached > 0 ? { detached } : {}),
          },
        } as RawRow)
      }
      outcome = acceptableOutcome
    },
    // Mismos registros de otra base: conservan su `updatedAt` (C5/C7).
    { restore: true },
  )
  if (!outcome) throw new Error('La fusión terminó sin resultado')
  return outcome
}
