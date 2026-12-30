// Restauración de backup en una única transacción atómica (07a D5, 07a D10):
// reemplaza las tablas presentes en el archivo, conserva el consentimiento de
// telemetría vigente y ejecuta el pipeline post-import en orden.
import { ALL_TABLES } from '@/domain/tableRegistry'
import { dedupeByLocalDate, isPerDayTable } from '@/domain/perDayTables'
import { ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY } from '@/domain/achievementKeys'
import { toLocalDateStr } from '@/domain/dates'
import { SETTINGS_META_KEY } from '@/domain/settings'
import { sanitizeWorkoutHeartRateRow } from '@/domain/heartRateQuality'
import { ensureAchievementClaimsBootstrapped } from '@/data/achievementClaimsBootstrap'
import { achievementClaimRepo } from '@/data/repositories/dexie/achievementClaimRepo'
import { metaRepo } from '@/data/repositories/dexie/metaRepo'
import { dexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import type { AchievementClaimRepository, MetaRepository } from '@/data/repositories/types'
import type { BackupFile } from './backupFormat'
import type { MaintenancePort, RawRow } from './port'
import { parseTelemetryConsent, pinTelemetryConsent } from './telemetryConsent'
import { defaultPostImportSteps, pruneOrphanHeartRates, runPostImportSteps, type ImportStep } from './postImport'
import { syncCaptureEnabled } from '@/data/sync/gate'

const hasTable = (backup: BackupFile, name: string): boolean =>
  Object.prototype.hasOwnProperty.call(backup.tables, name)

export interface ImportBackupDeps {
  port?: MaintenancePort
  claimRepo?: Pick<AchievementClaimRepository, 'claimIfAbsent'>
  meta?: Pick<MetaRepository, 'getJson' | 'setJson'>
  steps?: readonly ImportStep[]
}

// Restaura el backup reemplazando cada tabla presente en el archivo (aunque venga
// vacía). Una tabla ausente (backup viejo) no se toca. Los PRs no se importan: son
// derivados y se reconstruyen desde `workoutSets`. La rama `merge` se retiró en
// Fase 160 (Ola 2); «Añadir» vive en restore.ts con el motor de identidad.
export const importBackup = async (
  backup: BackupFile,
  options: { mode?: 'replace' } = {},
  deps: ImportBackupDeps = {},
): Promise<number> => {
  // Un llamador JS sin tipos que pida otro modo falla en vez de reemplazar en silencio.
  if (options.mode !== undefined && options.mode !== 'replace') {
    throw new Error(`importBackup: modo no soportado (${String(options.mode)})`)
  }
  const port = deps.port ?? dexieMaintenance
  const claimRepo = deps.claimRepo ?? achievementClaimRepo
  const meta = deps.meta ?? metaRepo
  const steps = deps.steps ?? defaultPostImportSteps
  let imported = 0
  const syncEnabled = syncCaptureEnabled(port.dbName)
  // Restauración con diff de sync: carga diferida del chunk de sync (no entra al bundle inicial).
  const syncRestore = syncEnabled ? await import('@/data/sync/restoreDiff') : undefined
  const transactionTables = syncEnabled
    ? [...ALL_TABLES, 'syncOutbox' as const, 'syncTombstones' as const, 'syncState' as const]
    : ALL_TABLES

  await port.write(
    transactionTables,
    async (tx) => {
      const before = syncRestore ? await syncRestore.readSyncRestoreSnapshot(tx) : undefined
      const restoreEpoch = new Date().toISOString()
      // Antes de tocar nada: el consentimiento que el usuario tiene hoy.
      const metaRows = (await tx.table('meta').toArray()) as { key?: unknown; value?: unknown }[]
      const currentConsent = parseTelemetryConsent(
        metaRows.find((row) => row.key === SETTINGS_META_KEY),
      )

      for (const name of ALL_TABLES) {
        if (name === 'prs' || name === 'achievementClaims') continue
        if (!hasTable(backup, name)) continue
        let rows = backup.tables[name] ?? []
        // La telemetría jamás se restaura: manda el consentimiento actual.
        if (name === 'meta') rows = pinTelemetryConsent(rows, currentConsent)
        // F148.5 (c): una fila por día — un backup viejo puede traer duplicados.
        if (isPerDayTable(name)) rows = dedupeByLocalDate(rows as { localDate?: string }[]).kept
        // F161 T8b: coveredMinutes es opcional; un valor inválido en la copia se
        // descarta para no envenenar la fusión por cobertura.
        if (name === 'workoutHeartRates') {
          rows = rows.map((row) =>
            row && typeof row === 'object'
              ? sanitizeWorkoutHeartRateRow(row as Record<string, unknown>)
              : row,
          )
        }
        const table = tx.table(name)
        await table.clear()
        if (rows.length > 0) await table.bulkAdd(rows as RawRow[])
        imported += rows.length
      }

      // F158/T4: claims de logros. Un backup nuevo trae la tabla y se restaura tal
      // cual; un backup viejo rearma los legacy desde el meta que acaba de quedar
      // importado (los claims actuales serían de otra instalación).
      if (hasTable(backup, 'achievementClaims')) {
        const rows = backup.tables.achievementClaims ?? []
        const claims = tx.table('achievementClaims')
        await claims.clear()
        if (rows.length > 0) await claims.bulkAdd(rows as RawRow[])
        imported += rows.length
      } else if (hasTable(backup, 'meta')) {
        await tx.table('achievementClaims').clear()
        await tx.table('meta').delete(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY)
        const { inserted } = await ensureAchievementClaimsBootstrapped({
          claimRepo,
          meta,
          todayLocalDate: toLocalDateStr(),
        })
        imported += inserted
      }

      await runPostImportSteps(tx, steps)
      if (hasTable(backup, 'workouts')) await pruneOrphanHeartRates(tx)

      if (syncRestore && before) {
        const after = await syncRestore.readSyncRestoreSnapshot(tx)
        await syncRestore.enqueueRestoreSyncDiff(tx, before, after, restoreEpoch, {
          replaceAll: true,
        })
      }
    },
    { restore: true },
  )

  return imported
}
