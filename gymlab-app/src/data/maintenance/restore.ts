// Fase 160 Ola 2: orquestación movida a data/maintenance (07a D5).
// Motor de identidad, Task 4: restaurar una copia eligiendo el modo (F150.2 Q6/Q7, C5).
// - «Sobrescribir»: antes guarda dentro de la app una copia de los datos actuales (Ajustes ›
//   Datos › «Copia previa a restaurar»); si esa copia falla, no se sobrescribe nada.
// - «Añadir»: suma lo que falte con el motor de identidad (sin duplicar, sin pisar
//   registros ajenos, gana lo más reciente). Una copia sin uid solo puede sobrescribir.
import { MERGED_TABLES, type Row, type TableRows } from '@/domain/identityMerge'
import { SYNCABLE_TABLES } from '@/domain/syncableTables'
import { applyIdentityMerge } from '@/data/identityMergeApply'
import { dexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import type { MaintenancePort } from './port'
import { exportBackup } from './exportBackup'
import { importBackup } from './importBackup'
import type { BackupFile } from './backupFormat'
import { saveRestoreCopy } from './snapshot'

export type RestoreMode = 'overwrite' | 'add'

export type AddResult =
  | { status: 'added'; inserted: number; updated: number }
  // La copia no traía nada que los datos no tuvieran: no hace falta recargar.
  | { status: 'nothing-new' }
  | { status: 'needs-overwrite' }
  | { status: 'blocked' }

export type RestoreResult = { status: 'overwritten'; count: number } | { status: 'safety-copy-failed' } | AddResult

// Las copias anteriores a v23 traen filas sin uid: no hay identidad para añadir sin duplicar.
export const canAddBackup = (backup: BackupFile): boolean =>
  SYNCABLE_TABLES.every((table) =>
    (backup.tables[table] ?? []).every((row) => {
      const uid = (row as Row | null)?.uid
      return typeof uid === 'string' && uid.length > 0
    }),
  )

export const addBackup = async (
  backup: BackupFile,
  port: MaintenancePort = dexieMaintenance,
): Promise<AddResult> => {
  if (!canAddBackup(backup)) return { status: 'needs-overwrite' }
  const source: TableRows = {}
  for (const table of MERGED_TABLES) {
    const rows = backup.tables[table]
    if (Array.isArray(rows)) source[table] = rows as Row[]
  }
  const outcome = await applyIdentityMerge(port, source)
  if (outcome.status === 'blocked') return { status: 'blocked' }
  let inserted = 0
  let updated = 0
  for (const counts of Object.values(outcome.counts)) {
    inserted += counts.inserted
    updated += counts.replaced
  }
  return inserted + updated === 0 ? { status: 'nothing-new' } : { status: 'added', inserted, updated }
}

export interface RestoreDeps {
  exportCurrent: () => Promise<BackupFile>
  saveCopy: (backup: BackupFile) => Promise<void>
  overwrite: (backup: BackupFile) => Promise<number>
  add: (backup: BackupFile) => Promise<AddResult>
}

export const defaultRestoreDeps: RestoreDeps = {
  exportCurrent: exportBackup,
  saveCopy: saveRestoreCopy,
  overwrite: (backup) => importBackup(backup, { mode: 'replace' }),
  add: addBackup,
}

// F150 U7: la copia previa al vínculo incluye las claves de navegador del usuario en
// la tabla `__browserStorage`. Al restaurar se devuelven a localStorage (solo las de
// la política de claves movidas; nunca sesión).
const restoreBrowserStorage = async (backup: BackupFile): Promise<void> => {
  const rows = backup.tables['__browserStorage']
  if (!Array.isArray(rows) || rows.length === 0) return
  try {
    const { restoreBrowserStorageFromRows } = await import('@/data/legacyLink/browserStorageMove')
    restoreBrowserStorageFromRows(rows)
  } catch {
    // Restaurar los datos no depende de las claves de navegador.
  }
}

export const restoreBackup = async (
  mode: RestoreMode,
  backup: BackupFile,
  deps: RestoreDeps = defaultRestoreDeps,
): Promise<RestoreResult> => {
  if (mode === 'add') {
    const added = await deps.add(backup)
    if (added.status === 'added' || added.status === 'nothing-new') await restoreBrowserStorage(backup)
    return added
  }
  // C5: antes de reemplazar, una copia de lo que se va a perder.
  try {
    await deps.saveCopy(await deps.exportCurrent())
  } catch {
    return { status: 'safety-copy-failed' }
  }
  const result = await deps.overwrite(backup)
  await restoreBrowserStorage(backup)
  return { status: 'overwritten', count: result }
}
