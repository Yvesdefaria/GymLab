// Propósito: La copia previa que se toma antes de v22 → v27 contiene todas las filas de las tablas legacy, incluidas fotos Blob, claims y duplicados por día.
// Cubre: F148.5 (T2, S2-S3)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { SCHEMA_VERSION } from '@/data/schemaInfo'
import {
  ensurePreMigrationSnapshot,
  latestSnapshot,
  latestSnapshotMeta,
  listSnapshots,
  loadSnapshotBackupFile,
} from '@/data/maintenance/snapshot'
import { storesForVersion } from '../../../helpers/migraciones/historicalSchemas'
import {
  fixtureRowsForVersion,
  type Row,
} from '../../../helpers/migraciones/historicalFixtures'
import { canonicalTableMap } from '../../../helpers/migraciones/migrationCompare'

const DB_NAME = 'GymLabDB'
const BACKUP_NAME = 'GymLabBackup'

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await Dexie.delete(BACKUP_NAME)
}

const seedV22 = async (): Promise<Record<string, Row[]>> => {
  const legacy = new Dexie(DB_NAME)
  legacy.version(22).stores(storesForVersion(22))
  await legacy.open()
  const fixture = fixtureRowsForVersion(22)
  for (const [table, rows] of Object.entries(fixture)) {
    await legacy.table(table).bulkAdd(rows)
  }
  legacy.close()
  return fixture
}

beforeEach(reset)
afterEach(reset)

it('la copia previa a v22 → v27 guarda todas las filas de todas las tablas', async () => {
  const fixture = await seedV22()
  const fixtureTables = Object.keys(fixture).sort()
  expect(fixtureTables).toEqual(Object.keys(storesForVersion(22)).sort())

  expect(await ensurePreMigrationSnapshot(SCHEMA_VERSION)).toBe('created')
  const meta = await latestSnapshotMeta()
  expect(meta).not.toBeNull()
  expect(meta!.fromVersion).toBe(22)
  expect(meta!.toVersion).toBe(SCHEMA_VERSION)

  const expectedCounts = Object.fromEntries(
    fixtureTables.map((table) => [table, fixture[table].length]),
  )
  expect(meta!.tableCounts).toEqual(expectedCounts)

  const snapshot = await latestSnapshot()
  expect(snapshot).not.toBeNull()
  expect(Object.keys(snapshot!.tables).sort()).toEqual(fixtureTables)

  const originalCanonical = await canonicalTableMap(fixture)
  const snapshotCanonical = await canonicalTableMap(snapshot!.tables as Record<string, Row[]>)
  expect(snapshotCanonical).toEqual(originalCanonical)

  const backupFile = await loadSnapshotBackupFile(meta!)
  expect(backupFile.app).toBe('GymLab')
  expect(backupFile.version).toBe(1)
  expect(backupFile.schemaVersion).toBe(22)
  expect(await canonicalTableMap(backupFile.tables as Record<string, Row[]>)).toEqual(
    originalCanonical,
  )

  // Repetir sin cambios reutiliza la misma copia (no duplica ni rota).
  expect(await ensurePreMigrationSnapshot(SCHEMA_VERSION)).toBe('exists')
  expect(await listSnapshots()).toHaveLength(1)
})
