// Backup/restore completo de la base (IndexedDB) a un archivo JSON.
// La entrega ramifica: en nativo se escribe en Cache y se abre el share sheet
// del sistema (el WebView de Android no maneja descargas ni navigator.share);
// en web se mantiene el <a download> de siempre.
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { db } from './repositories/dexie/db'
import { markRestoreTransaction } from './repositories/dexie/syncHooks'
import { achievementClaimRepo } from './repositories/dexie/achievementClaimRepo'
import { metaRepo } from './repositories/dexie/metaRepo'
import { ensureAchievementClaimsBootstrapped } from './achievementClaimsBootstrap'
import { migrateJournalNotesToWorkouts } from './sessionNoteMigration'
import { rebuildPrsAndVolumes } from './migrations/rebuildPrsAndVolumes'
import { logger } from '@/lib/logger'
import { SETTINGS_META_KEY } from '@/domain/settings'
import { toLocalDateStr } from '@/domain/dates'
import { ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY } from '@/domain/achievementKeys'
import type { AchievementClaimCandidate } from '@/domain/achievementClaims'
import type { WorkoutSet } from '@/domain/types'
import { dedupeByLocalDate, isNewerPerDayRow, isPerDayTable, type PerDayRow } from '@/domain/perDayTables'
import { backfillCatalogRefs } from './migrations/backfillCatalogRefs'

export interface BackupFile {
  app: string
  version: number
  // Versión de schema con la que se exportó. Opcional en backups viejos.
  schemaVersion?: number
  exportedAt: string
  tables: Record<string, unknown[]>
}

// Lista explícita de tablas incluidas en el backup: las 30 del schema (F158/T2
// incluye achievementClaims; la semántica legacy de import se completa en T4).
// Al agregar una tabla al schema, sumarla acá: exportBackup la cubre y las tablas
// ausentes de un backup viejo se ignoran al importar.
export const ALL_TABLES = [
  'exercises',
  'routines',
  'routineDays',
  'routineItems',
  'workouts',
  'workoutSets',
  'papers',
  'guides',
  'profile',
  'activeProgram',
  'prs',
  'exerciseAlias',
  'meta',
  'socialProfiles',
  'posts',
  'postMedia',
  'bodyWeight',
  'bodyMeasurements',
  'skinfolds',
  'exerciseNotes',
  'dailySteps',
  'sessionJournals',
  'benchmarkResults',
  'foods',
  'mealEntries',
  'supplements',
  'progressPhotos',
  'workoutTemplates',
  'periodizationPlans',
  'achievementClaims',
] as const

// Vuelca todas las tablas conocidas a un objeto { tabla: filas } para el backup.
// Cierre pre-push S14: todas las lecturas van en una sola transacción de lectura, así
// la copia (también la previa a restaurar) no mezcla instantes entre tablas.
export const exportBackup = async (): Promise<BackupFile> => {
  const tables: Record<string, unknown[]> = {}
  await db.transaction('r', ALL_TABLES, async () => {
    for (const name of ALL_TABLES) {
      tables[name] = await db.table(name).toArray()
    }
  })
  return {
    app: 'GymLab',
    version: 1,
    schemaVersion: db.verno,
    exportedAt: new Date().toISOString(),
    tables,
  }
}

const backupFileName = (): string =>
  `gymlab-backup-${new Date().toISOString().slice(0, 10)}.json`

// Barrido de exports anteriores: la limpieza se difiere al PRÓXIMO export para no
// correr carrera con la app receptora (R3-BACKUP-CLEANUP: borrar justo después de
// `Share.share` puede dejar sin archivo a quien todavía lo está leyendo). El
// archivo recién compartido queda en Cache hasta el siguiente barrido.
const clearStaleBackupExports = async (): Promise<void> => {
  try {
    const { files } = await Filesystem.readdir({ path: '', directory: Directory.Cache })
    await Promise.all(
      files
        .filter((file) => file.name.startsWith('gymlab-backup-') && file.name.endsWith('.json'))
        .map((file) =>
          Filesystem.deleteFile({ path: file.name, directory: Directory.Cache }).catch(() => {}),
        ),
    )
  } catch {
    // Best-effort: un listado fallido no bloquea la entrega.
  }
}

// Nativo: escribe el JSON como texto UTF-8 en Cache (compartible por el
// FileProvider por defecto) y abre el share sheet para guardar/compartir.
const downloadNative = async (json: string): Promise<void> => {
  // Antes de escribir el nuevo: los exports viejos ya no están en uso (sus shares
  // resolvieron hace rato y el nombre es único por día).
  await clearStaleBackupExports()
  const { uri } = await Filesystem.writeFile({
    path: backupFileName(),
    data: json,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  })
  await Share.share({ title: 'GymLab', dialogTitle: 'GymLab', files: [uri] })
}

// Entrega del backup: ramifica por plataforma. La entrega NO se verifica; el
// copy del flujo pide guardar el archivo antes de continuar (spec §4.2).
export const downloadBackup = async (backup: BackupFile): Promise<void> => {
  // Compacto: los backups con fotos crecen y la indentación no aporta nada.
  const json = JSON.stringify(backup)
  if (Capacitor.isNativePlatform()) {
    await downloadNative(json)
    return
  }
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName()
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// Valida que el JSON sea un backup de GymLab (app + tabla de tablas) antes de importar.
// Rechaza un backup de un schema futuro que esta app no puede entender.
export const parseBackup = (text: string): BackupFile | null => {
  try {
    const data = JSON.parse(text) as BackupFile
    if (data.app !== 'GymLab' || !data.tables || typeof data.tables !== 'object') return null
    if (typeof data.version !== 'number') return null
    if (
      typeof data.schemaVersion === 'number' &&
      typeof db.verno === 'number' &&
      data.schemaVersion > db.verno
    ) {
      logger.warn('backup', 'backup de un schema futuro', { schemaVersion: data.schemaVersion })
      return null
    }
    return data
  } catch (error) {
    logger.warn('backup', 'backup ilegible: JSON inválido', { error })
    return null
  }
}

type MetaRow = { key?: unknown; value?: unknown }

// El consentimiento de telemetría es una decisión actual del usuario, no un dato
// portable: un backup no debe otorgarlo (ni revocarlo). Se lee el valor vigente
// antes de que el archivo reemplace `meta` y se vuelve a fijar en las filas.
const parseTelemetryConsent = (row: MetaRow | undefined): boolean => {
  if (!row || typeof row.value !== 'string') return false
  try {
    const parsed: unknown = JSON.parse(row.value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false
    return (parsed as { telemetry?: unknown }).telemetry === true
  } catch {
    return false
  }
}

const pinTelemetryConsent = (rows: unknown[], consent: boolean): unknown[] =>
  rows.map((row) => {
    if (!row || typeof row !== 'object') return row
    const record = row as Record<string, unknown>
    if (record.key !== SETTINGS_META_KEY || typeof record.value !== 'string') return row
    let stored: unknown
    try {
      stored = JSON.parse(record.value)
    } catch {
      return row
    }
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return row
    return {
      ...record,
      value: JSON.stringify({ ...(stored as Record<string, unknown>), telemetry: consent }),
    }
  })

const hasTable = (backup: BackupFile, name: string): boolean =>
  Object.prototype.hasOwnProperty.call(backup.tables, name)

// Restaura el backup en una única transacción atómica.
// - `replace` (default): una tabla presente en el archivo reemplaza la actual, incluso
//   si viene vacía. Una tabla ausente (backup viejo) no se toca.
// - `merge`: agrega/actualiza filas sin borrar las actuales.
// Los PRs no se importan: son derivados y se reconstruyen desde `workoutSets`.
type PerDayImportRow = { id: number; localDate?: unknown; uid?: unknown } & Record<string, unknown>
type MergeIdentityRow = { id?: unknown; uid?: unknown } & Record<string, unknown>

// Una copia sin `uid` (v22) no debe borrar el `uid` que v23 ya asignó a la fila local.
const keepExistingUid = async <T extends { id?: unknown; uid?: unknown }>(
  table: { get: (id: number) => Promise<unknown> },
  row: T,
): Promise<T> => {
  if (typeof row.uid === 'string' || typeof row.id !== 'number') return row
  const existing = (await table.get(row.id)) as { uid?: unknown } | undefined
  if (typeof existing?.uid !== 'string') return row
  return { ...row, uid: existing.uid }
}

// Merge de una tabla de una fila por día: el día existente solo se actualiza si la
// copia es más reciente (C4/C7, mismo desempate que `dedupeByLocalDate`) y conserva
// su id y su uid; un día nuevo cuyo id ya usa otro día recibe un id libre (nunca pisa
// otro día). Una fila sin `localDate` (archivo editado a mano) se guarda por id como
// antes de v24. Un `uid` que ya pertenece a otra fila se descarta y el hook de sync
// asigna uno nuevo.
const mergePerDayRows = async (name: string, rows: PerDayImportRow[]): Promise<void> => {
  const table = db.table(name)
  const withoutForeignUid = async (row: PerDayImportRow, targetId: number) => {
    if (typeof row.uid !== 'string') return row
    const owner = (await table.where('uid').equals(row.uid).first()) as { id: number } | undefined
    if (!owner || owner.id === targetId) return row
    const { uid: _foreign, ...rest } = row
    return rest as PerDayImportRow
  }
  for (const row of rows) {
    if (typeof row.localDate !== 'string') {
      const safe = await withoutForeignUid(row, row.id)
      await table.put((await keepExistingUid(table, safe)) as never)
      continue
    }
    const sameDay = (await table.where('localDate').equals(row.localDate).first()) as
      | (PerDayImportRow & { updatedAt?: string; createdAt?: string })
      | undefined
    if (sameDay) {
      if (!isNewerPerDayRow(row as unknown as PerDayRow, sameDay as unknown as PerDayRow)) {
        continue
      }
      const localUid = typeof sameDay.uid === 'string' ? sameDay.uid : undefined
      const source = localUid ? row : await withoutForeignUid(row, sameDay.id)
      const merged: PerDayImportRow = { ...source, id: sameDay.id }
      if (localUid) merged.uid = localUid
      await table.put(merged as never)
      continue
    }
    const idTaken = (await table.get(row.id)) !== undefined
    const last = (await table.orderBy('id').last()) as { id: number } | undefined
    const id = idTaken ? (last?.id ?? 0) + 1 : row.id
    await table.put({ ...(await withoutForeignUid(row, id)), id })
  }
}

export const importBackup = async (
  backup: BackupFile,
  options: { mode?: 'replace' | 'merge' } = {}
): Promise<number> => {
  const mode = options.mode ?? 'replace'
  let imported = 0
  await db.transaction('rw', ALL_TABLES, async (tx) => {
    // F148.5 (e): las filas restauradas conservan su `updatedAt` (C5).
    markRestoreTransaction(tx)
    // Antes de tocar nada: el consentimiento que el usuario tiene hoy.
    const metaRows = (await tx.table('meta').toArray()) as MetaRow[]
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
      if (mode === 'replace') {
        await db.table(name).clear()
        if (rows.length > 0) await db.table(name).bulkAdd(rows as never[])
      } else if (isPerDayTable(name)) {
        await mergePerDayRows(name, rows as PerDayImportRow[])
      } else if (rows.length > 0) {
        const table = db.table(name)
        const merged: unknown[] = []
        for (const row of rows) {
          if (!row || typeof row !== 'object' || Array.isArray(row)) {
            merged.push(row)
            continue
          }
          merged.push(await keepExistingUid(table, row as MergeIdentityRow))
        }
        await table.bulkPut(merged as never[])
      }
      imported += rows.length
    }

    // F158/T4: claims de logros. Un backup nuevo trae la tabla y se restaura tal
    // cual (replace) o se une por clave natural (merge) — el id/uid del otro
    // dispositivo no es identidad válida y chocaría con los índices únicos.
    if (hasTable(backup, 'achievementClaims')) {
      const rows = backup.tables.achievementClaims ?? []
      if (mode === 'replace') {
        await db.achievementClaims.clear()
        if (rows.length > 0) await db.achievementClaims.bulkAdd(rows as never[])
        imported += rows.length
      } else {
        // Solo filas con clave natural: una fila sin `claimKey` no es un claim y
        // se duplicaría en cada merge (archivo manipulado).
        const candidates = (rows as AchievementClaimCandidate[]).filter(
          (row) => typeof row?.claimKey === 'string' && row.claimKey.length > 0,
        )
        const { inserted } = await achievementClaimRepo.claimIfAbsent(candidates)
        imported += inserted.length
      }
    } else if (hasTable(backup, 'meta')) {
      // Backup viejo: no tiene claims, solo el meta legacy. Replace NO conserva
      // los claims actuales (serían de otra instalación) y ambos modos rearman
      // los legacy desde el meta que acaba de quedar importado.
      if (mode === 'replace') {
        await db.achievementClaims.clear()
        await db.meta.delete(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY)
      }
      const { inserted } = await ensureAchievementClaimsBootstrapped({
        claimRepo: achievementClaimRepo,
        meta: metaRepo,
        todayLocalDate: toLocalDateStr(),
      })
      imported += inserted
    }

    // F148.5 (d): una copia anterior a v23 trae entrenos sin `routineSlug`: se completan
    // con la misma lógica que la migración (dentro de la restauración, sin re-estampar).
    await backfillCatalogRefs({
      routines: db.table('routines'),
      routineDays: db.table('routineDays'),
      workouts: db.table('workouts'),
      activeProgram: db.table('activeProgram'),
    })

    // PRs derivados: mejor peso por ejercicio+reps de las series que quedaron.
    const sets = (await db.table('workoutSets').toArray()) as WorkoutSet[]
    const { prs } = rebuildPrsAndVolumes(sets)
    const prsTable = db.table('prs')
    await prsTable.clear()
    if (prs.length > 0) await prsTable.bulkAdd(prs as never[])

    // F84: un backup previo a la unificación puede traer notas de journal;
    // se mueven a workouts.notes y se limpia el campo viejo.
    await migrateJournalNotesToWorkouts(tx)
  })
  return imported
}
