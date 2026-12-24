// Propósito: v25 → v26/v27 es aditiva: crea sync y wearables vacías, conserva todas las filas y campos de las tablas legacy, toma la copia previa completa y la migración no encola nada con hooks y cuenta activa.
// Cubre: F150 U3 (riesgo datos guardados, diseño §4.1) · Ejecutar: npx vitest run tests/unit/data/migraciones/v26.migration.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { SCHEMA_VERSION } from '@/data/schemaInfo'
import {
  ensurePreMigrationSnapshot,
  latestSnapshot,
  latestSnapshotMeta,
} from '@/data/maintenance/snapshot'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import { SYNC_STATE_TABLES } from '@/domain/sync'
import { ALL_TABLES } from '@/domain/tableRegistry'
import { storesForVersion } from '../../../helpers/migraciones/historicalSchemas'
import { fixtureRowsForVersion, type Row } from '../../../helpers/migraciones/historicalFixtures'
import { canonicalTableMap, canonicalRows } from '../../../helpers/migraciones/migrationCompare'
import { randomUUID } from 'node:crypto'
import { closeOpened, openDbWithHooks } from '../../../helpers/sincronizacion/syncDb'

const DB_NAME = 'GymLabDB'
const BACKUP_NAME = 'GymLabBackup'

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await Dexie.delete(BACKUP_NAME)
}

const seedLegacy = async (name: string, version: number) => {
  const legacy = new Dexie(name)
  legacy.version(version).stores(storesForVersion(version))
  await legacy.open()
  const fixture = fixtureRowsForVersion(version)
  for (const [table, rows] of Object.entries(fixture)) {
    if (rows.length > 0) await legacy.table(table).bulkAdd(rows)
  }
  legacy.close()
  return fixture
}

beforeEach(reset)
afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
  await reset()
})

describe('migración v25 → v26/v27', () => {
  it('crea las tablas de sync/wearables vacías y conserva datos y campos byte-a-byte', async () => {
    const fixture = await seedLegacy(DB_NAME, 25)
    const fixtureTables = Object.keys(fixture).sort()
    expect(fixtureTables).toEqual(Object.keys(storesForVersion(25)).sort())

    expect(await ensurePreMigrationSnapshot(SCHEMA_VERSION)).toBe('created')
    const meta = await latestSnapshotMeta()
    expect(meta).not.toBeNull()
    expect(meta!.fromVersion).toBe(25)
    expect(meta!.toVersion).toBe(SCHEMA_VERSION)
    expect(meta!.tableCounts).toEqual(
      Object.fromEntries(fixtureTables.map((table) => [table, fixture[table].length])),
    )
    const snapshot = await latestSnapshot()
    expect(await canonicalTableMap(snapshot!.tables as Record<string, Row[]>)).toEqual(
      await canonicalTableMap(fixture),
    )

    await db.open()
    expect(db.verno).toBe(27)
    expect(db.verno).toBe(SCHEMA_VERSION)
    expect(db.tables.map((table) => table.name).sort()).toEqual(
      [...ALL_TABLES, ...SYNC_STATE_TABLES].sort(),
    )

    for (const table of ALL_TABLES) {
      const finalRows = (await db.table(table).toArray()) as Row[]
      expect(await canonicalRows(table, finalRows), table).toEqual(
        await canonicalRows(table, fixture[table] ?? []),
      )
    }
    for (const table of SYNC_STATE_TABLES) {
      expect(await db.table(table).count(), table).toBe(0)
    }

    const outboxIndexes = db.table('syncOutbox').schema.indexes.map((index) => index.name)
    expect(outboxIndexes).toContain('[tableName+recordKey]')
    expect(outboxIndexes).toContain('status')
    expect(outboxIndexes).toContain('nextAttemptAt')
    expect(
      db
        .table('syncOutbox')
        .schema.indexes.find((index) => index.name === '[tableName+recordKey]')?.unique,
    ).toBe(true)
    expect(db.table('syncCursors').schema.primKey.keyPath).toBe('tableName')
    expect(db.table('syncState').schema.primKey.keyPath).toBe('key')
    expect(db.table('syncTombstones').schema.primKey.keyPath).toEqual([
      'tableName',
      'recordKey',
    ])

    // Segunda apertura: no-op absoluto.
    const beforeReopen = await canonicalTableMap(
      Object.fromEntries(
        await Promise.all(
          ALL_TABLES.map(async (table) => [table, (await db.table(table).toArray()) as Row[]]),
        ),
      ),
    )
    db.close()
    await db.open()
    expect(db.verno).toBe(27)
    const afterReopen = await canonicalTableMap(
      Object.fromEntries(
        await Promise.all(
          ALL_TABLES.map(async (table) => [table, (await db.table(table).toArray()) as Row[]]),
        ),
      ),
    )
    expect(afterReopen).toEqual(beforeReopen)
  })

  it('una migración real v24 → v26 con hooks y cuenta activa no encola nada', async () => {
    setAccountsUiEnabledForTests(true)
    const name = dbNameFor(randomUUID())
    await seedLegacy(name, 24)
    const account = await openDbWithHooks(name)
    expect(account.verno).toBe(27)
    expect(await account.table('syncOutbox').count()).toBe(0)
    expect(await account.table('syncTombstones').count()).toBe(0)
    expect(await account.table('workouts').count()).toBeGreaterThan(0)
  })
})
