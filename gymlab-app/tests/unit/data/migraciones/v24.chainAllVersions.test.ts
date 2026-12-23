// Propósito: La cadena real v1 → v26 (todas las versiones publicadas) no pierde datos: conserva filas/campos byte-a-byte, agrega uid/updatedAt/catálogo/identidad natural, deduplica solo lo documentado y es idempotente.
// Cubre: F148.5 (T2, S2-S3)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { isUidV7 } from '@/data/repositories/dexie/uid'
import { SCHEMA_VERSION } from '@/data/schemaInfo'
import { META_KEYS } from '@/domain/metaKeys'
import { mergeSessionNotes } from '@/domain/sessionNotes'
import { ALL_TABLES } from '@/domain/tableRegistry'
import { SYNC_STATE_TABLES } from '@/domain/sync'
import {
  NEW_SYNCABLE_TABLES,
  ORIGINAL_SYNC_TABLES,
  SYNCABLE_TABLES,
} from '@/domain/syncableTables'
import { ensurePreMigrationSnapshot, latestSnapshot } from '@/data/maintenance/snapshot'
import {
  HISTORICAL_VERSIONS,
  type HistoricalVersion,
  storesForVersion,
} from '../../../helpers/migraciones/historicalSchemas'
import {
  FIXTURE,
  fixtureRowsForVersion,
  type Row,
} from '../../../helpers/migraciones/historicalFixtures'
import {
  canonicalDatabase,
  keyedRows,
  normalizeRow,
  normalizeValue,
} from '../../../helpers/migraciones/migrationCompare'

const DB_NAME = 'GymLabDB'
const BACKUP_NAME = 'GymLabBackup'

const isOriginalSync = (table: string): boolean =>
  (ORIGINAL_SYNC_TABLES as readonly string[]).includes(table)

const isNewSyncable = (table: string): boolean =>
  (NEW_SYNCABLE_TABLES as readonly string[]).includes(table)

const expectIsoString = (value: unknown, label = 'updatedAt'): void => {
  expect(typeof value, label).toBe('string')
  expect(Number.isNaN(Date.parse(value as string)), `${label} ISO`).toBe(false)
}

const droppedIdsFor = (table: string, version: number): readonly number[] => {
  if (version >= 23) return []
  if (table === 'bodyWeight' && version >= 3) return [FIXTURE.droppedDuplicateIds.bodyWeight]
  if (table === 'bodyMeasurements' && version >= 4) {
    return [FIXTURE.droppedDuplicateIds.bodyMeasurements]
  }
  if (table === 'skinfolds' && version >= 4) return [FIXTURE.droppedDuplicateIds.skinfolds]
  return []
}

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await Dexie.delete(BACKUP_NAME)
}

const seedLegacy = async (version: HistoricalVersion): Promise<Record<string, Row[]>> => {
  const legacy = new Dexie(DB_NAME)
  legacy.version(version).stores(storesForVersion(version))
  await legacy.open()
  expect(legacy.verno).toBe(version)
  const fixture = fixtureRowsForVersion(version)
  for (const [table, rows] of Object.entries(fixture)) {
    await legacy.table(table).bulkAdd(rows)
  }
  legacy.close()
  return fixture
}

const assertRebuiltPrs = (finalRows: Row[], fixture: Record<string, Row[]>): void => {
  expect(finalRows).toHaveLength(2)
  const sets = fixture.workoutSets ?? []
  const set5 = sets.find((row) => row.id === 10)!
  const set10 = sets.find((row) => row.id === 11)!
  const byReps = new Map(finalRows.map((row) => [row.reps, row]))
  const expected = [
    { reps: 5, exerciseId: 1, weightKg: 80, date: set5.createdAt },
    { reps: 10, exerciseId: 1, weightKg: 60, date: set10.createdAt },
  ]
  for (const exp of expected) {
    const row = byReps.get(exp.reps)
    expect(row, `prs reps ${exp.reps}`).toBeDefined()
    expect(row).toMatchObject({
      exerciseId: exp.exerciseId,
      weightKg: exp.weightKg,
      reps: exp.reps,
      date: exp.date,
    })
    expect(Object.keys(row!).sort()).toEqual([
      'date',
      'exerciseId',
      'id',
      'reps',
      'uid',
      'updatedAt',
      'weightKg',
    ])
    expect(isUidV7(row!.uid as string)).toBe(true)
    expectIsoString(row!.updatedAt, 'prs.updatedAt')
  }
  expect(new Set(finalRows.map((row) => row.uid)).size).toBe(2)
  // El PR viejo (70 kg) no sobrevive: la tabla derivada se reconstruye desde las series.
  expect(finalRows.some((row) => row.weightKg === 70)).toBe(false)
}

const assertTablePreserved = async (
  table: string,
  version: HistoricalVersion,
  originalRows: Row[],
  finalRows: Row[],
  snapshotTables: Record<string, Row[]>,
  fixture: Record<string, Row[]>,
): Promise<void> => {
  const droppedIds = droppedIdsFor(table, version)
  expect(finalRows, `${table} v${version} cantidad`).toHaveLength(
    originalRows.length - droppedIds.length,
  )
  const finalByKey = keyedRows(table, finalRows)
  const originalByKey = keyedRows(table, originalRows)
  const snapshotByKey = keyedRows(table, (snapshotTables[table] ?? []) as Row[])

  for (const droppedId of droppedIds) {
    expect(finalByKey.has(droppedId), `${table}/${droppedId} descartada`).toBe(false)
    const original = originalByKey.get(droppedId)!
    const inSnapshot = snapshotByKey.get(droppedId)
    expect(inSnapshot, `${table}/${droppedId} recuperable en snapshot`).toBeDefined()
    expect(await normalizeRow(inSnapshot!)).toEqual(await normalizeRow(original))
  }

  for (const [key, originalRow] of originalByKey) {
    if (droppedIds.includes(key as number)) continue
    const finalRow = finalByKey.get(key)
    expect(finalRow, `${table}/${String(key)} presente`).toBeDefined()
    const expectedKeys = new Set(Object.keys(originalRow))
    const isOrig = isOriginalSync(table)
    const isNew = isNewSyncable(table)

    for (const [field, value] of Object.entries(originalRow)) {
      if (table === 'workouts' && field === 'totalVolume' && version < 18) {
        // v18 elimina la cache derivada de volumen (documentado en migrations.ts).
        expectedKeys.delete(field)
        expect(finalRow).not.toHaveProperty('totalVolume')
        continue
      }
      if (table === 'sessionJournals' && field === 'note' && version < 15) {
        // v15 mueve la nota del journal al workout y limpia el campo viejo.
        expectedKeys.delete(field)
        expect(finalRow).not.toHaveProperty('note')
        continue
      }
      if (field === 'uid' && isOrig && version >= 18 && version <= 20) {
        // v21 reasigna los uid v4 de las 7 tablas de sync a v7.
        expect(isUidV7(finalRow!.uid as string), `${table}/${String(key)} uid v7`).toBe(true)
        expect(finalRow!.uid, `${table}/${String(key)} uid v4 reemplazado`).not.toBe(value)
        continue
      }
      if (table === 'workouts' && field === 'notes' && version >= 5 && version < 15) {
        const journal = (fixture.sessionJournals ?? []).find(
          (row) => row.workoutId === originalRow.id,
        )
        const expectedNotes = mergeSessionNotes(
          String(value ?? ''),
          String(journal?.note ?? ''),
        )
        expect(finalRow!.notes, `${table}/${String(key)} notes unificadas`).toBe(expectedNotes)
        continue
      }
      expect(
        await normalizeValue(finalRow![field]),
        `${table}/${String(key)}.${field}`,
      ).toEqual(await normalizeValue(value))
    }

    if (table === 'workouts' && version === 1) {
      // v2 rellena localDate y routineDayId en entrenos existentes.
      expectedKeys.add('localDate')
      expectedKeys.add('routineDayId')
      const started = new Date(originalRow.startedAt as string)
      const expectedLocalDate = `${started.getFullYear()}-${String(started.getMonth() + 1).padStart(2, '0')}-${String(started.getDate()).padStart(2, '0')}`
      expect(finalRow!.localDate, `${table}/${String(key)} localDate v2`).toBe(expectedLocalDate)
      expect(finalRow!.routineDayId, `${table}/${String(key)} routineDayId v2`).toBeNull()
    }

    if (isOrig && version < 18) {
      expectedKeys.add('uid')
      expectedKeys.add('updatedAt')
      expect(isUidV7(finalRow!.uid as string), `${table}/${String(key)} uid v18`).toBe(true)
      const source = (originalRow.createdAt ??
        originalRow.startedAt ??
        originalRow.localDate) as string | undefined
      if (typeof source === 'string') {
        expect(finalRow!.updatedAt, `${table}/${String(key)} updatedAt v18`).toBe(source)
      } else {
        expectIsoString(finalRow!.updatedAt, `${table}/${String(key)} updatedAt v18`)
      }
    }

    if (isNew) {
      expectedKeys.add('uid')
      expectedKeys.add('updatedAt')
      expect(isUidV7(finalRow!.uid as string), `${table}/${String(key)} uid v23`).toBe(true)
      const source = (originalRow.createdAt ??
        originalRow.testedAt ??
        originalRow.localDate) as string | undefined
      if (typeof source === 'string') {
        expect(finalRow!.updatedAt, `${table}/${String(key)} updatedAt v23`).toBe(source)
      } else {
        expectIsoString(finalRow!.updatedAt, `${table}/${String(key)} updatedAt v23`)
      }
    }

    if (table === 'workouts' && originalRow.id === 1) {
      expectedKeys.add('routineSlug')
      expect(finalRow!.routineSlug).toBe(FIXTURE.catalogRoutineSlug)
      // En v1 el entreno no tenía routineDayId: v2 lo deja en null y no hay dayIndex.
      if (version === 1) {
        expect(finalRow).not.toHaveProperty('dayIndex')
      } else {
        expectedKeys.add('dayIndex')
        expect(finalRow!.dayIndex).toBe(FIXTURE.catalogDayIndex)
      }
    }
    if (table === 'activeProgram' && originalRow.id === 1) {
      expectedKeys.add('routineSlug')
      expect(finalRow!.routineSlug).toBe(FIXTURE.catalogRoutineSlug)
      // v25: el singleton gana updatedAt; para filas viejas se deriva de createdAt.
      expectedKeys.add('updatedAt')
      expect(finalRow!.updatedAt).toBe(originalRow.createdAt)
    }

    expect(Object.keys(finalRow!).sort(), `${table}/${String(key)} claves`).toEqual(
      [...expectedKeys].sort(),
    )
  }
}

beforeEach(reset)
afterEach(reset)

it.each(HISTORICAL_VERSIONS)(
  'cadena real v%i → v26 conserva datos, sincroniza y es idempotente',
  async (version) => {
    const fixture = await seedLegacy(version)

    // Copia previa real del arranque: permite recuperar lo descartado por el dedupe.
    expect(await ensurePreMigrationSnapshot(SCHEMA_VERSION)).toBe('created')
    const snapshot = await latestSnapshot()
    expect(snapshot).not.toBeNull()
    expect(snapshot!.fromVersion).toBe(version)
    expect(snapshot!.toVersion).toBe(SCHEMA_VERSION)
    const fixtureTables = Object.keys(fixture).sort()
    expect(Object.keys(snapshot!.tableCounts).sort()).toEqual(fixtureTables)
    expect(snapshot!.tableCounts).toEqual(
      Object.fromEntries(fixtureTables.map((table) => [table, fixture[table].length])),
    )

    await db.open()
    expect(db.verno).toBe(26)
    expect(db.verno).toBe(SCHEMA_VERSION)
    expect(db.tables.map((table) => table.name).sort()).toEqual(
      [...ALL_TABLES, ...SYNC_STATE_TABLES].sort(),
    )

    const expectedDropped =
      version >= 23
        ? null
        : version >= 4
          ? {
              bodyWeight: FIXTURE.droppedDuplicateIds.bodyWeight,
              bodyMeasurements: FIXTURE.droppedDuplicateIds.bodyMeasurements,
              skinfolds: FIXTURE.droppedDuplicateIds.skinfolds,
            }
          : version === 3
            ? { bodyWeight: FIXTURE.droppedDuplicateIds.bodyWeight }
            : null
    const metaRows = (await db.table('meta').toArray()) as Row[]
    const metaByKey = new Map(metaRows.map((row) => [row.key as string, row]))
    const originalMeta = fixture.meta ?? []
    for (const row of originalMeta) {
      const finalMeta = metaByKey.get(row.key as string)
      expect(finalMeta, `meta/${String(row.key)} presente`).toBeDefined()
      expect(await normalizeRow(finalMeta!)).toEqual(await normalizeRow(row))
    }
    const unresolved = metaByKey.get(META_KEYS.migrationV23Unresolved)
    if (version < 23) {
      expect(unresolved, 'meta.migrationV23Unresolved').toBeDefined()
      expect(JSON.parse(unresolved!.value as string)).toEqual({ workouts: 1 })
    } else {
      // Una base v23/v24 ya migró antes: no vuelve a escribir los contadores de v23.
      expect(unresolved, 'meta.migrationV23Unresolved').toBeUndefined()
    }
    if (expectedDropped) {
      const dropped = metaByKey.get(META_KEYS.migrationV23Dropped)
      expect(dropped, 'meta.migrationV23Dropped').toBeDefined()
      expect(JSON.parse(dropped!.value as string)).toEqual(expectedDropped)
    } else {
      expect(metaByKey.has(META_KEYS.migrationV23Dropped)).toBe(false)
    }
    const finalPlans = (await db.table('periodizationPlans').toArray()) as Row[]
    const activePlans = finalPlans.filter((plan) => plan.isActive === true)
    expect(activePlans, 'exactamente un plan activo (C8)').toHaveLength(finalPlans.length > 0 ? 1 : 0)
    const expectedPointerKey = META_KEYS['periodization.activeUid']
    const expectedPointer = activePlans[0]?.uid as string | undefined
    if (expectedPointer !== undefined) {
      const pointer = metaByKey.get(expectedPointerKey)
      expect(pointer, 'meta.periodization.activeUid').toBeDefined()
      expect(pointer!.value).toBe(expectedPointer)
      expectIsoString(pointer!.updatedAt, 'periodization.activeUid.updatedAt')
    }
    const expectedMetaKeys = new Set<string>([
      ...originalMeta.map((row) => row.key as string),
      ...(version < 23 ? [META_KEYS.migrationV23Unresolved] : []),
      ...(expectedDropped ? [META_KEYS.migrationV23Dropped] : []),
      ...(expectedPointer !== undefined ? [expectedPointerKey] : []),
    ])
    expect([...metaByKey.keys()].sort()).toEqual([...expectedMetaKeys].sort())

    for (const table of ALL_TABLES) {
      if (table === 'meta') continue
      const finalRows = (await db.table(table).toArray()) as Row[]
      const originalRows = fixture[table] ?? []
      if (table === 'prs' && version < 17) {
        // v16 borra la tabla vieja y v17 la reconstruye desde workoutSets (derivada).
        assertRebuiltPrs(finalRows, fixture)
        continue
      }
      if (originalRows.length === 0) {
        expect(finalRows, `${table} v${version} sin filas`).toHaveLength(0)
        continue
      }
      await assertTablePreserved(
        table,
        version,
        originalRows,
        finalRows,
        snapshot!.tables as Record<string, Row[]>,
        fixture,
      )
    }

    // Toda tabla sincronizable: uid v7 presente y único (global) y updatedAt con fecha.
    const seenUids = new Set<string>()
    for (const table of SYNCABLE_TABLES) {
      const uidIndex = db.table(table).schema.indexes.find((index) => index.name === 'uid')
      expect(uidIndex?.unique, `${table} índice uid único`).toBe(true)
      const rows = (await db.table(table).toArray()) as Row[]
      for (const row of rows) {
        const uid = row.uid as string
        expect(isUidV7(uid), `${table} uid v7`).toBe(true)
        expect(seenUids.has(uid), `${table} uid único`).toBe(false)
        seenUids.add(uid)
        expectIsoString(row.updatedAt, `${table}.updatedAt`)
      }
    }

    // Segunda apertura: no-op absoluto.
    const beforeReopen = await canonicalDatabase(db)
    db.close()
    await db.open()
    expect(db.verno).toBe(26)
    expect(await canonicalDatabase(db)).toEqual(beforeReopen)
  },
)
