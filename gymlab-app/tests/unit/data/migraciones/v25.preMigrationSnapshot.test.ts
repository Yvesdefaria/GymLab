// Propósito: La copia previa a v24 → v25 se toma antes de abrir la base y conserva todas las filas de las 30 tablas sin los campos que agrega v25.
// Cubre: F150 U2 (S4, riesgo datos guardados) · Ejecutar: npx vitest run tests/unit/data/migraciones/v25.preMigrationSnapshot.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import {
  ensurePreMigrationSnapshot,
  latestSnapshot,
  latestSnapshotMeta,
  listSnapshots,
} from '@/data/maintenance/snapshot'
import { ALL_TABLES } from '@/domain/tableRegistry'
import { storesForVersion } from '../../../helpers/migraciones/historicalSchemas'
import { fixtureRowsForVersion, type Row } from '../../../helpers/migraciones/historicalFixtures'
import { canonicalTableMap } from '../../../helpers/migraciones/migrationCompare'

const DB_NAME = 'GymLabDB'
const BACKUP_NAME = 'GymLabBackup'

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await Dexie.delete(BACKUP_NAME)
}

const seedV24 = async (): Promise<Record<string, Row[]>> => {
  const legacy = new Dexie(DB_NAME)
  legacy.version(24).stores(storesForVersion(24))
  await legacy.open()
  const fixture = fixtureRowsForVersion(24)
  for (const [table, rows] of Object.entries(fixture)) {
    if (rows.length > 0) await legacy.table(table).bulkAdd(rows)
  }
  legacy.close()
  return fixture
}

beforeEach(reset)
afterEach(reset)

it('la copia previa a v24 → v25 guarda todas las filas antes de migrar', async () => {
  const fixture = await seedV24()
  expect(Object.keys(fixture).sort()).toEqual([...ALL_TABLES].sort())

  expect(await ensurePreMigrationSnapshot(25)).toBe('created')
  const meta = await latestSnapshotMeta()
  expect(meta).not.toBeNull()
  expect(meta!.fromVersion).toBe(24)
  expect(meta!.toVersion).toBe(25)
  expect(meta!.tableCounts).toEqual(
    Object.fromEntries(ALL_TABLES.map((table) => [table, fixture[table].length])),
  )

  const snapshot = await latestSnapshot()
  expect(snapshot).not.toBeNull()
  expect(await canonicalTableMap(snapshot!.tables as Record<string, Row[]>)).toEqual(
    await canonicalTableMap(fixture),
  )
  const snapProgram = (snapshot!.tables.activeProgram as Row[])[0]
  expect(snapProgram).not.toHaveProperty('updatedAt')
  expect(await listSnapshots()).toHaveLength(1)

  await db.open()
  expect(db.verno).toBe(26)
  expect((await db.table('activeProgram').get(1))?.updatedAt).toBe(fixture.activeProgram[0].createdAt)
})
