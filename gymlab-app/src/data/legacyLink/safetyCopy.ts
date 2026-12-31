// F150 U7 (S5): copia de seguridad completa del teléfono antes de mover nada.
// Incluye todas las tablas de la base anónima (fotos incluidas) y las claves de
// navegador del usuario; se guarda en la copia previa de la cuenta (Ajustes ›
// Datos › «Copia previa a restaurar») y se comprueba leyéndola de vuelta.
import { ANON_DB_NAME, backupDbNameFor } from '@/domain/accountDb'
import type { BackupFile } from '@/data/maintenance/backupFormat'
import {
  latestRestoreCopyMeta,
  loadRestoreCopyBackupFile,
  saveRestoreCopy,
} from '@/data/maintenance/snapshot'
import { readAnonDatabase, type RawDatabase } from './anonDb'
import { readBrowserStorageSnapshot } from './browserStorageMove'
import type { SafeStorage } from '@/data/browserStorage'

export interface SafetyCopyOutcome {
  verifiedAt: string
  tables: Record<string, number>
  browserStorageKeys: string[]
}

const normalize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalize)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const item = (value as Record<string, unknown>)[key]
      if (item === undefined) continue
      out[key] = normalize(item)
    }
    return out
  }
  return value
}

const sameRows = (a: unknown[], b: unknown[]): boolean =>
  a.length === b.length && JSON.stringify(normalize(a)) === JSON.stringify(normalize(b))

const BROWSER_STORAGE_TABLE = '__browserStorage'

export const buildSafetyBackupFile = (
  raw: RawDatabase,
  browserStorage: Record<string, string>,
  exportedAt: string,
  schemaVersion: number,
): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion,
  exportedAt,
  tables: {
    ...raw.tables,
    ...(Object.keys(browserStorage).length > 0
      ? {
          [BROWSER_STORAGE_TABLE]: Object.entries(browserStorage).map(([key, value]) => ({
            key,
            value,
          })),
        }
      : {}),
  },
})

export const saveVerifiedSafetyCopy = async (input: {
  accountId: string
  now: Date
  storage?: SafeStorage
  schemaVersion?: number
  anonDbName?: string
}): Promise<SafetyCopyOutcome> => {
  const raw = await readAnonDatabase(input.anonDbName ?? ANON_DB_NAME)
  if (!raw) throw new Error('safety-copy-no-source')
  const browserStorage = readBrowserStorageSnapshot(input.storage)
  const exportedAt = input.now.toISOString()
  const file = buildSafetyBackupFile(
    raw,
    browserStorage,
    exportedAt,
    input.schemaVersion ?? 1,
  )
  const backupDbName = backupDbNameFor(input.accountId)
  await saveRestoreCopy(file, backupDbName, 'link')

  const meta = await latestRestoreCopyMeta(backupDbName)
  if (!meta) throw new Error('safety-copy-missing')
  const readBack = await loadRestoreCopyBackupFile(meta, backupDbName)
  for (const [table, rows] of Object.entries(file.tables)) {
    const copied = readBack.tables[table]
    if (!Array.isArray(copied) || !sameRows(rows, copied)) {
      throw new Error(`safety-copy-mismatch:${table}`)
    }
  }
  const copiedRows = readBack.tables[BROWSER_STORAGE_TABLE] ?? []
  const copiedStorage: Record<string, string> = {}
  for (const item of copiedRows) {
    if (!item || typeof item !== 'object') continue
    const rec = item as { key?: unknown; value?: unknown }
    if (typeof rec.key === 'string' && typeof rec.value === 'string') copiedStorage[rec.key] = rec.value
  }
  for (const [key, value] of Object.entries(browserStorage)) {
    if (copiedStorage[key] !== value) throw new Error(`safety-copy-mismatch:storage:${key}`)
  }
  const counts: Record<string, number> = {}
  for (const [table, rows] of Object.entries(file.tables)) {
    if (table === BROWSER_STORAGE_TABLE) continue
    counts[table] = rows.length
  }
  return {
    verifiedAt: exportedAt,
    tables: counts,
    browserStorageKeys: Object.keys(browserStorage).sort(),
  }
}
