// F148.5 (a): copia automática de la base local antes de cualquier migración de esquema.
// Abre `GymLabDB` en modo dinámico (sin declarar versiones, así no migra) para leer la
// versión instalada; si es menor que la del código, copia todas las tablas a una base
// aparte (`GymLabBackup`). Sin copia no se migra: el arranque lo decide con el resultado.
// No importa el singleton `db` para no abrirlo (ni migrarlo) por accidente.
import Dexie from 'dexie'
import type { BackupFile } from './backup'
import { bootAccountId } from './activeAccount'
import { ANON_BACKUP_DB_NAME, ANON_DB_NAME, backupDbNameFor, dbNameFor } from '@/domain/accountDb'

// Nombres sin cuenta (los de siempre). Con cuenta activa se usan los de esa cuenta.
export const APP_DB_NAME = ANON_DB_NAME
export const BACKUP_DB_NAME = ANON_BACKUP_DB_NAME

// F148.4: base y copia de la cuenta activa (la misma que abre db.ts al arrancar).
export const currentAppDbName = (): string => dbNameFor(bootAccountId())
export const currentBackupDbName = (): string => backupDbNameFor(bootAccountId())
export const MAX_SNAPSHOTS = 2

export interface MigrationSnapshot {
  id?: number
  fromVersion: number
  toVersion: number
  createdAt: string
  tables: Record<string, unknown[]>
}

export type SnapshotOutcome = 'none' | 'created' | 'exists' | 'failed'

const openBackupDb = () => {
  const backup = new Dexie(currentBackupDbName())
  // La clave única por salto evita copias duplicadas entre pestañas y permite comprobar
  // si ya existe con `count()`, sin deserializar las copias guardadas.
  backup.version(1).stores({ snapshots: '++id, createdAt, &[fromVersion+toVersion]' })
  // Copia previa a «Sobrescribir» al restaurar (C5): se guarda dentro de la app, solo la
  // última. Vive en esta base para que el reset de fábrica la borre junto con las demás.
  backup.version(2).stores({ restoreCopies: '++id, createdAt' })
  return backup
}

const restoreCopiesOf = (backup: Dexie) => backup.table<MigrationSnapshot, number>('restoreCopies')

// Guarda (reemplaza) la copia previa a restaurar. Si falla, lanza: no se sobrescribe nada.
export const saveRestoreCopy = async (file: BackupFile): Promise<void> => {
  const backup = openBackupDb()
  try {
    const version = file.schemaVersion ?? 0
    await backup.transaction('rw', 'restoreCopies', async () => {
      await restoreCopiesOf(backup).clear()
      await restoreCopiesOf(backup).add({
        fromVersion: version,
        toVersion: version,
        createdAt: new Date().toISOString(),
        tables: file.tables,
      })
    })
  } finally {
    backup.close()
  }
}

export const latestRestoreCopy = async (): Promise<MigrationSnapshot | null> => {
  if (!(await Dexie.exists(currentBackupDbName()))) return null
  const backup = openBackupDb()
  try {
    return (await restoreCopiesOf(backup).orderBy(':id').last()) ?? null
  } finally {
    backup.close()
  }
}

const snapshotsOf = (backup: Dexie) => backup.table<MigrationSnapshot, number>('snapshots')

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
    const jump = snapshots.where('[fromVersion+toVersion]').equals([fromVersion, targetVersion])
    if ((await jump.count()) > 0) return 'exists'

    // Lectura consistente de todas las tablas en una sola transacción de solo lectura.
    const src = source
    const tables: Record<string, unknown[]> = {}
    await src.transaction('r', src.tables, async () => {
      for (const table of src.tables) tables[table.name] = await table.toArray()
    })

    let duplicate = false
    await backup.transaction('rw', snapshots, async () => {
      // Otra pestaña pudo guardar el mismo salto mientras copiábamos.
      if ((await jump.count()) > 0) {
        duplicate = true
        return
      }
      await snapshots.add({ fromVersion, toVersion: targetVersion, createdAt: new Date().toISOString(), tables })
      const ids = await snapshots.orderBy(':id').primaryKeys()
      const stale = ids.slice(0, Math.max(0, ids.length - MAX_SNAPSHOTS))
      if (stale.length > 0) await snapshots.bulkDelete(stale)
    })
    return duplicate ? 'exists' : 'created'
  } catch {
    return 'failed'
  } finally {
    source?.close()
    backup?.close()
  }
}

// Formato de backup importable (mismo que `exportBackup`) a partir de una copia guardada.
export const snapshotToBackupFile = (s: MigrationSnapshot): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: s.fromVersion,
  exportedAt: s.createdAt,
  tables: s.tables,
})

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

// Copias guardadas, de la más vieja a la más reciente.
export const listSnapshots = async (): Promise<MigrationSnapshot[]> => {
  if (!(await Dexie.exists(currentBackupDbName()))) return []
  const backup = openBackupDb()
  try {
    return await snapshotsOf(backup).orderBy(':id').toArray()
  } finally {
    backup.close()
  }
}

export const latestSnapshot = async (): Promise<MigrationSnapshot | null> => {
  const all = await listSnapshots()
  return all.at(-1) ?? null
}
