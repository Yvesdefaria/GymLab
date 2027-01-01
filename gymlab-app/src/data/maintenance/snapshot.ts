// Fase 160 Ola 2: orquestación movida a data/maintenance (07a D5).
// F148.5 (a): copia automática de la base local antes de cualquier migración de esquema.
// Abre `GymLabDB` en modo dinámico (sin declarar versiones, así no migra) para leer la
// versión instalada; si es menor que la del código, copia todas las tablas a una base
// aparte (`GymLabBackup`). Sin copia no se migra: el arranque lo decide con el resultado.
// No importa el singleton `db` para no abrirlo (ni migrarlo) por accidente.
import Dexie, { type Table } from 'dexie'
import type { BackupFile } from './backupFormat'
import { compareSyncTimestamps } from '@/domain/syncTimestamps'
import { bootAccountId } from '@/data/activeAccount'
import { ANON_BACKUP_DB_NAME, ANON_DB_NAME, backupDbNameFor, dbNameFor } from '@/domain/accountDb'

// Nombres sin cuenta (los de siempre). Con cuenta activa se usan los de esa cuenta.
export const APP_DB_NAME = ANON_DB_NAME
export const BACKUP_DB_NAME = ANON_BACKUP_DB_NAME

// F148.4: base y copia de la cuenta activa (la misma que abre db.ts al arrancar).
export const currentAppDbName = (): string => dbNameFor(bootAccountId())
export const currentBackupDbName = (): string => backupDbNameFor(bootAccountId())
export const MAX_SNAPSHOTS = 2

// Huella barata por tabla (conteo + último updatedAt/id): detecta cambios sin leer la base.
export interface TableFingerprint {
  count: number
  maxUpdatedAt?: string
  maxId?: string | number
}
export type SnapshotFingerprint = Record<string, TableFingerprint>

export interface SnapshotMeta {
  id?: number
  fromVersion: number
  toVersion: number
  createdAt: string
  tableCounts: Record<string, number>
  fingerprint: SnapshotFingerprint
  // F150 U7: 'link' identifica la copia previa al vínculo (no es una copia previa a restaurar).
  kind?: 'link' | string
}

export interface MigrationSnapshot extends SnapshotMeta {
  tables: Record<string, unknown[]>
}

export type SnapshotOutcome = 'none' | 'created' | 'exists' | 'failed'

interface LegacySnapshot {
  id?: number
  fromVersion: number
  toVersion: number
  createdAt: string
  tables?: Record<string, unknown[]>
  tableCounts?: Record<string, number>
  fingerprint?: SnapshotFingerprint
  kind?: string
}

interface SnapshotTablePayload {
  snapshotId: number
  table: string
  rows: unknown[]
}

interface RestoreCopyTablePayload {
  restoreCopyId: number
  table: string
  rows: unknown[]
}

const isGreater = (candidate: string | number, current: string | number): boolean =>
  typeof candidate === typeof current
    ? candidate > current
    : String(candidate) > String(current)

// Misma huella para una copia nueva y para una copia legada v2 (a partir de sus filas).
const fingerprintFromTables = (
  tables: Record<string, unknown[]>,
): { tableCounts: Record<string, number>; fingerprint: SnapshotFingerprint } => {
  const tableCounts: Record<string, number> = {}
  const fingerprint: SnapshotFingerprint = {}
  for (const name of Object.keys(tables).sort()) {
    const rows = Array.isArray(tables[name]) ? (tables[name] as unknown[]) : []
    tableCounts[name] = rows.length
    let maxUpdatedAt: string | undefined
    let maxId: string | number | undefined
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const record = row as Record<string, unknown>
      if (
        typeof record.updatedAt === 'string' &&
        (maxUpdatedAt === undefined || compareSyncTimestamps(record.updatedAt, maxUpdatedAt) > 0)
      ) {
        maxUpdatedAt = record.updatedAt
      }
      const id = record.id
      if (
        (typeof id === 'number' || typeof id === 'string') &&
        (maxId === undefined || isGreater(id, maxId))
      ) {
        maxId = id
      }
    }
    const entry: TableFingerprint = { count: rows.length }
    if (maxUpdatedAt !== undefined) entry.maxUpdatedAt = maxUpdatedAt
    if (maxId !== undefined) entry.maxId = maxId
    fingerprint[name] = entry
  }
  return { tableCounts, fingerprint }
}

const sameFingerprint = (a: SnapshotFingerprint | undefined, b: SnapshotFingerprint): boolean =>
  JSON.stringify(a ?? {}) === JSON.stringify(b)

const moveLegacyPayload = async (
  metaTable: Table<LegacySnapshot, number>,
  payloadTable: Table<Record<string, unknown>, unknown>,
  idField: 'snapshotId' | 'restoreCopyId',
): Promise<void> => {
  const records = await metaTable.toArray()
  for (const record of records) {
    if (!record.tables || typeof record.tables !== 'object') continue
    const tables = record.tables
    for (const [table, rows] of Object.entries(tables)) {
      await payloadTable.put({
        [idField]: record.id,
        table,
        rows: Array.isArray(rows) ? rows : [],
      })
    }
    const { tables: _tables, ...rest } = record
    const { tableCounts, fingerprint } = fingerprintFromTables(tables)
    await metaTable.put({ ...rest, tableCounts, fingerprint })
  }
}

const openBackupDb = (dbName: string = currentBackupDbName()) => {
  const backup = new Dexie(dbName)
  // La clave única por salto evita copias duplicadas entre pestañas y permite comprobar
  // si ya existe con `count()`, sin deserializar las copias guardadas.
  backup.version(1).stores({ snapshots: '++id, createdAt, &[fromVersion+toVersion]' })
  // Copia previa a «Sobrescribir» al restaurar (C5): se guarda dentro de la app, solo la
  // última. Vive en esta base para que el reset de fábrica la borre junto con las demás.
  backup.version(2).stores({ restoreCopies: '++id, createdAt' })
  // v3: metadatos y payload por tabla separados; las copias v2 se migran en el upgrade.
  backup
    .version(3)
    .stores({
      snapshotTables: '[snapshotId+table], snapshotId',
      restoreCopyTables: '[restoreCopyId+table], restoreCopyId',
    })
    .upgrade(async (tx) => {
      await moveLegacyPayload(
        tx.table('snapshots') as unknown as Table<LegacySnapshot, number>,
        tx.table('snapshotTables') as unknown as Table<Record<string, unknown>, unknown>,
        'snapshotId',
      )
      await moveLegacyPayload(
        tx.table('restoreCopies') as unknown as Table<LegacySnapshot, number>,
        tx.table('restoreCopyTables') as unknown as Table<Record<string, unknown>, unknown>,
        'restoreCopyId',
      )
    })
  return backup
}

const snapshotsOf = (backup: Dexie) => backup.table<SnapshotMeta, number>('snapshots')
const restoreCopiesOf = (backup: Dexie) => backup.table<SnapshotMeta, number>('restoreCopies')
const snapshotTablesOf = (backup: Dexie) =>
  backup.table<SnapshotTablePayload, [number, string]>('snapshotTables')
const restoreCopyTablesOf = (backup: Dexie) =>
  backup.table<RestoreCopyTablePayload, [number, string]>('restoreCopyTables')

const readSnapshotTables = async (
  backup: Dexie,
  snapshotId: number | undefined,
): Promise<Record<string, unknown[]>> => {
  const tables: Record<string, unknown[]> = {}
  if (snapshotId === undefined) return tables
  const payload = await snapshotTablesOf(backup).where('snapshotId').equals(snapshotId).toArray()
  for (const row of payload) tables[row.table] = row.rows
  return tables
}

const readRestoreCopyTables = async (
  backup: Dexie,
  restoreCopyId: number | undefined,
): Promise<Record<string, unknown[]>> => {
  const tables: Record<string, unknown[]> = {}
  if (restoreCopyId === undefined) return tables
  const payload = await restoreCopyTablesOf(backup)
    .where('restoreCopyId')
    .equals(restoreCopyId)
    .toArray()
  for (const row of payload) tables[row.table] = row.rows
  return tables
}

const toBackupFile = (meta: SnapshotMeta, tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: meta.fromVersion,
  exportedAt: meta.createdAt,
  tables,
})

// Guarda (reemplaza) la copia previa a restaurar. Si falla, lanza: no se sobrescribe nada.
export const saveRestoreCopy = async (
  file: BackupFile,
  backupDbName: string = currentBackupDbName(),
  kind?: 'link',
): Promise<void> => {
  const backup = openBackupDb(backupDbName)
  try {
    const version = file.schemaVersion ?? 0
    const tables = file.tables ?? {}
    const { tableCounts, fingerprint } = fingerprintFromTables(tables)
    await backup.transaction('rw', [restoreCopiesOf(backup), restoreCopyTablesOf(backup)], async () => {
      await restoreCopyTablesOf(backup).clear()
      await restoreCopiesOf(backup).clear()
      const id = await restoreCopiesOf(backup).add({
        fromVersion: version,
        toVersion: version,
        createdAt: new Date().toISOString(),
        tableCounts,
        fingerprint,
        ...(kind ? { kind } : {}),
      })
      for (const [table, rows] of Object.entries(tables)) {
        await restoreCopyTablesOf(backup).put({
          restoreCopyId: id,
          table,
          rows: Array.isArray(rows) ? rows : [],
        })
      }
    })
  } finally {
    backup.close()
  }
}

export const latestRestoreCopyMeta = async (
  backupDbName: string = currentBackupDbName(),
): Promise<SnapshotMeta | null> => {
  if (!(await Dexie.exists(backupDbName))) return null
  const backup = openBackupDb(backupDbName)
  try {
    return (await restoreCopiesOf(backup).orderBy(':id').last()) ?? null
  } finally {
    backup.close()
  }
}

// Copia previa al vínculo (F150 U7): se guarda en la misma ranura que la copia previa
// a restaurar, distinguida por `kind: 'link'`.
export const latestLinkCopyMeta = async (
  backupDbName: string = currentBackupDbName(),
): Promise<SnapshotMeta | null> => {
  if (!(await Dexie.exists(backupDbName))) return null
  const backup = openBackupDb(backupDbName)
  try {
    const all = await restoreCopiesOf(backup).orderBy(':id').toArray()
    return all.reverse().find((entry) => entry.kind === 'link') ?? null
  } finally {
    backup.close()
  }
}

// Copia previa a restaurar (la de «Sobrescribir»), sin confundirla con la del vínculo.
export const latestRestoreOnlyCopyMeta = async (
  backupDbName: string = currentBackupDbName(),
): Promise<SnapshotMeta | null> => {
  if (!(await Dexie.exists(backupDbName))) return null
  const backup = openBackupDb(backupDbName)
  try {
    const all = await restoreCopiesOf(backup).orderBy(':id').toArray()
    return all.reverse().find((entry) => entry.kind !== 'link') ?? null
  } finally {
    backup.close()
  }
}

export const deleteRestoreCopy = async (
  backupDbName: string = currentBackupDbName(),
): Promise<void> => {
  if (!(await Dexie.exists(backupDbName))) return
  const backup = openBackupDb(backupDbName)
  try {
    await backup.transaction('rw', [restoreCopiesOf(backup), restoreCopyTablesOf(backup)], async () => {
      await restoreCopyTablesOf(backup).clear()
      await restoreCopiesOf(backup).clear()
    })
  } finally {
    backup.close()
  }
}

export const latestRestoreCopy = async (): Promise<MigrationSnapshot | null> => {
  if (!(await Dexie.exists(currentBackupDbName()))) return null
  const backup = openBackupDb()
  try {
    const meta = (await restoreCopiesOf(backup).orderBy(':id').last()) ?? null
    if (!meta) return null
    return { ...meta, tables: await readRestoreCopyTables(backup, meta.id) }
  } finally {
    backup.close()
  }
}

export const loadRestoreCopyBackupFile = async (
  meta: SnapshotMeta,
  backupDbName: string = currentBackupDbName(),
): Promise<BackupFile> => {
  const backup = openBackupDb(backupDbName)
  try {
    return toBackupFile(meta, await readRestoreCopyTables(backup, meta.id))
  } finally {
    backup.close()
  }
}

export const ensurePreMigrationSnapshot = async (targetVersion: number): Promise<SnapshotOutcome> => {
  let source: Dexie | null = null
  let backup: Dexie | null = null
  try {
    if (!(await Dexie.exists(currentAppDbName()))) return 'none'
    source = new Dexie(currentAppDbName())
    await source.open()
    const fromVersion = source.verno
    if (fromVersion >= targetVersion) return 'none'

    backup = openBackupDb()
    const snapshots = snapshotsOf(backup)
    const payload = snapshotTablesOf(backup)
    const src = source
    const bak = backup
    let outcome: SnapshotOutcome = 'created'

    // Lectura consistente (review review-f629212e4930da6d): todas las tablas en una sola
    // transacción de lectura, así otra pestaña no puede escribir entre dos tablas; la huella
    // sale de esas mismas filas con la misma función que las copias guardadas.
    const tables: Record<string, unknown[]> = {}
    await src.transaction('r', src.tables, async () => {
      for (const table of src.tables) tables[table.name] = await table.toArray()
    })
    const { tableCounts, fingerprint } = fingerprintFromTables(tables)
    await bak.transaction('rw', [snapshots, payload], async () => {
        const jump = snapshots
          .where('[fromVersion+toVersion]')
          .equals([fromVersion, targetVersion])
        const existing = await jump.first()
        if (existing && sameFingerprint(existing.fingerprint, fingerprint)) {
          outcome = 'exists'
          return
        }
        // Rotación primero: borrar lo viejo antes de agregar deja lugar para la copia
        // nueva; si el alta falla, la transacción revierte también el borrado.
        const toDelete = new Set<number>()
        if (existing?.id !== undefined) toDelete.add(existing.id)
        const allIds = (await snapshots.orderBy(':id').primaryKeys()) as number[]
        const others = allIds.filter((id) => id !== existing?.id)
        const keepOthers = Math.max(0, MAX_SNAPSHOTS - 1)
        for (const id of others.slice(0, Math.max(0, others.length - keepOthers))) {
          toDelete.add(id)
        }
        if (toDelete.size > 0) {
          const ids = [...toDelete]
          await payload.where('snapshotId').anyOf(ids).delete()
          await snapshots.bulkDelete(ids)
        }
        const id = await snapshots.add({
          fromVersion,
          toVersion: targetVersion,
          createdAt: new Date().toISOString(),
          tableCounts,
          fingerprint,
        })
        for (const [name, rows] of Object.entries(tables)) {
          await payload.put({ snapshotId: id, table: name, rows })
        }
      })
    return outcome
  } catch (error) {
    // Sin datos del usuario en el mensaje: el error original va como objeto aparte.
    console.error('No se pudo guardar la copia de seguridad previa a la actualización', error)
    return 'failed'
  } finally {
    source?.close()
    backup?.close()
  }
}

// Formato de backup importable (mismo que `exportBackup`) a partir de una copia guardada.
export const snapshotToBackupFile = (s: MigrationSnapshot): BackupFile => toBackupFile(s, s.tables)

export const loadSnapshotBackupFile = async (meta: SnapshotMeta): Promise<BackupFile> => {
  const backup = openBackupDb()
  try {
    return toBackupFile(meta, await readSnapshotTables(backup, meta.id))
  } finally {
    backup.close()
  }
}

// Exporta la base tal como está instalada, sin migrarla (modo dinámico). Lo usa la
// pantalla de copia fallida para que el usuario descargue sus datos antes de seguir.
export const exportInstalledDatabase = async (): Promise<BackupFile> => {
  // Sin base instalada no hay datos que perder: un backup vacío deja seguir al usuario.
  if (!(await Dexie.exists(currentAppDbName()))) {
    return { app: 'GymLab', version: 1, schemaVersion: 0, exportedAt: new Date().toISOString(), tables: {} }
  }
  const source = new Dexie(currentAppDbName())
  try {
    await source.open()
    const tables: Record<string, unknown[]> = {}
    await source.transaction('r', source.tables, async () => {
      for (const table of source.tables) tables[table.name] = await table.toArray()
    })
    return { app: 'GymLab', version: 1, schemaVersion: source.verno, exportedAt: new Date().toISOString(), tables }
  } finally {
    source.close()
  }
}

// F148.7 (Q10): el reset de fábrica promete «borra todos tus datos»: también las copias.
export const deleteAllSnapshots = (): Promise<void> => Dexie.delete(currentBackupDbName())

// Metadatos de copias guardadas, de la más vieja a la más reciente (sin cargar filas).
export const listSnapshots = async (): Promise<SnapshotMeta[]> => {
  if (!(await Dexie.exists(currentBackupDbName()))) return []
  const backup = openBackupDb()
  try {
    return await snapshotsOf(backup).orderBy(':id').toArray()
  } finally {
    backup.close()
  }
}

export const latestSnapshotMeta = async (): Promise<SnapshotMeta | null> => {
  if (!(await Dexie.exists(currentBackupDbName()))) return null
  const backup = openBackupDb()
  try {
    return (await snapshotsOf(backup).orderBy(':id').last()) ?? null
  } finally {
    backup.close()
  }
}

// Compatibilidad: devuelve la copia completa (hidratada). La UI usa `latestSnapshotMeta`.
export const latestSnapshot = async (): Promise<MigrationSnapshot | null> => {
  if (!(await Dexie.exists(currentBackupDbName()))) return null
  const backup = openBackupDb()
  try {
    const meta = (await snapshotsOf(backup).orderBy(':id').last()) ?? null
    if (!meta) return null
    return { ...meta, tables: await readSnapshotTables(backup, meta.id) }
  } finally {
    backup.close()
  }
}
