// Propósito: v26 → v27 es aditiva: crea wearableDays, wearableSessions y workoutHeartRates vacías, conserva byte-a-byte las 30 tablas y el estado de sync existentes, toma la copia previa 26→27 completa y no encola nada con hooks y cuenta activa.
// Cubre: Fase 161 T4 (datos guardados) · Ejecutar: npx vitest run tests/unit/data/migraciones/v27.migration.test.ts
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
const NEW_TABLES = ['wearableDays', 'wearableSessions', 'workoutHeartRates'] as const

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

describe('migración v26 → v27', () => {
  it('crea las tres tablas de wearables vacías y conserva el resto byte-a-byte', async () => {
    const fixture = await seedLegacy(DB_NAME, 26)
    expect(SCHEMA_VERSION).toBe(27)

    expect(await ensurePreMigrationSnapshot(27)).toBe('created')
    const meta = await latestSnapshotMeta()
    expect(meta).not.toBeNull()
    expect(meta!.fromVersion).toBe(26)
    expect(meta!.toVersion).toBe(27)
    const fixtureTables = Object.keys(fixture).sort()
    expect(Object.keys(meta!.tableCounts).sort()).toEqual(fixtureTables)
    expect(meta!.tableCounts).toEqual(
      Object.fromEntries(fixtureTables.map((table) => [table, fixture[table].length])),
    )
    const snapshot = await latestSnapshot()
    expect(await canonicalTableMap(snapshot!.tables as Record<string, Row[]>)).toEqual(
      await canonicalTableMap(fixture),
    )

    await db.open()
    expect(db.verno).toBe(27)
    expect(db.tables.map((table) => table.name).sort()).toEqual(
      [...ALL_TABLES, ...SYNC_STATE_TABLES].sort(),
    )

    for (const table of ALL_TABLES) {
      if ((NEW_TABLES as readonly string[]).includes(table)) {
        expect(await db.table(table).count(), `${table} nace vacía`).toBe(0)
        continue
      }
      const finalRows = (await db.table(table).toArray()) as Row[]
      expect(await canonicalRows(table, finalRows), table).toEqual(
        await canonicalRows(table, fixture[table] ?? []),
      )
    }
    for (const table of SYNC_STATE_TABLES) {
      const finalRows = (await db.table(table).toArray()) as Row[]
      expect(await canonicalRows(table, finalRows), table).toEqual(
        await canonicalRows(table, fixture[table] ?? []),
      )
    }

    expect(db.table('wearableDays').schema.indexes.map((index) => index.name)).toContain('localDate')
    expect(
      db
        .table('wearableDays')
        .schema.indexes.find((index) => index.name === 'localDate')?.unique,
    ).toBe(true)
    expect(
      db
        .table('wearableSessions')
        .schema.indexes.find((index) => index.name === 'sessionKey')?.unique,
    ).toBe(true)
    expect(
      db
        .table('workoutHeartRates')
        .schema.indexes.find((index) => index.name === 'workoutUid')?.unique,
    ).toBe(true)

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

  it('una migración real v25 → v27 con hooks y cuenta activa no encola nada', async () => {
    setAccountsUiEnabledForTests(true)
    const name = dbNameFor(randomUUID())
    await seedLegacy(name, 25)
    const account = await openDbWithHooks(name)
    expect(account.verno).toBe(27)
    expect(await account.table('syncOutbox').count()).toBe(0)
    expect(await account.table('syncTombstones').count()).toBe(0)
    expect(await account.table('workouts').count()).toBeGreaterThan(0)
    for (const table of NEW_TABLES) expect(await account.table(table).count()).toBe(0)
  })
})
