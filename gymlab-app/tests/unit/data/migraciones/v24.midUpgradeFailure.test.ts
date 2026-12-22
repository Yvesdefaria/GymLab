// Propósito: Un fallo inyectado dentro del upgrade v23 deja la base en v22 intacta y la copia previa completa; el arranque queda en error reintentable (no bloqueado) y el reintento no pierde datos.
// Cubre: F148.5 (T2, S2-S3)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const INJECTED_MESSAGE = 'fallo inyectado en la migración v23'

const uidMock = vi.hoisted(() => ({ fail: false }))

vi.mock('@/data/repositories/dexie/uid', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/data/repositories/dexie/uid')>()
  return {
    ...actual,
    newUid: () => {
      if (uidMock.fail) throw new Error(INJECTED_MESSAGE)
      return actual.newUid()
    },
  }
})

import { db } from '@/data/repositories/dexie/db'
import { SCHEMA_VERSION } from '@/data/schemaInfo'
import { META_KEYS } from '@/domain/metaKeys'
import { createSeedingStore } from '@/app/seedingStore'
import {
  ensurePreMigrationSnapshot,
  latestSnapshot,
  listSnapshots,
} from '@/data/maintenance/snapshot'
import { storesForVersion } from '../../../helpers/migraciones/historicalSchemas'
import {
  fixtureRowsForVersion,
  type Row,
} from '../../../helpers/migraciones/historicalFixtures'
import {
  canonicalDatabase,
  canonicalTableMap,
} from '../../../helpers/migraciones/migrationCompare'

const DB_NAME = 'GymLabDB'
const BACKUP_NAME = 'GymLabBackup'

const reset = async (): Promise<void> => {
  uidMock.fail = false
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

it('fallo a mitad de v23: base en v22 intacta, snapshot completo y gate de reintento documentado', async () => {
  const fixture = await seedV22()
  const originalCanonical = await canonicalTableMap(fixture)
  uidMock.fail = true

  const logs: Array<{ message: string; error: unknown }> = []
  const store = createSeedingStore({
    ensureSnapshot: () => ensurePreMigrationSnapshot(SCHEMA_VERSION),
    carryDeviceMeta: async () => {},
    // El arranque mínimo lee Ajustes de Dexie: abre la base y dispara el upgrade.
    loadSettings: async () => {
      await db.open()
      return {}
    },
    applyLanguage: async () => {},
    isSeedCurrent: async () => true,
    ensureProfile: async () => {},
    runReseed: async () => {},
    logError: (message, error) => logs.push({ message, error }),
  })

  await store.prepare()

  // El snapshot previo sí se creó: la copia existe antes de migrar.
  expect(await listSnapshots()).toHaveLength(1)
  const snapshot = await latestSnapshot()
  expect(snapshot).not.toBeNull()
  expect(snapshot!.fromVersion).toBe(22)
  expect(snapshot!.toVersion).toBe(SCHEMA_VERSION)
  expect(await canonicalTableMap(snapshot!.tables as Record<string, Row[]>)).toEqual(
    originalCanonical,
  )

  // Comportamiento real del arranque ante un fallo del upgrade (no del snapshot):
  // error recuperable con reintento, NO `blocked` (SnapshotFailedGate es solo para
  // fallos de la copia previa). El mensaje propaga el error del upgrade.
  const state = store.getState()
  expect(state.booted).toBe(true)
  expect(state.blocked).toBe(false)
  expect(state.status).toBe('error')
  expect(state.error ?? '').toContain(INJECTED_MESSAGE)
  expect(logs.map((entry) => entry.message)).toContain('falló el arranque mínimo')
  expect(db.isOpen()).toBe(false)

  // La transacción de upgrade se revirtió completa: base sigue en v22 y sin escrituras
  // parciales (ni dedupe, ni meta keys, ni routineSlug/dayIndex, ni uid nuevos).
  const probe = new Dexie(DB_NAME)
  await probe.open()
  expect(probe.verno).toBe(22)
  expect(await canonicalDatabase(probe)).toEqual(originalCanonical)
  const metaRows = (await probe.table('meta').toArray()) as Row[]
  expect(metaRows.some((row) => row.key === META_KEYS.migrationV23Dropped)).toBe(false)
  expect(metaRows.some((row) => row.key === META_KEYS.migrationV23Unresolved)).toBe(false)
  const workouts = (await probe.table('workouts').toArray()) as Row[]
  expect(workouts.every((row) => !('routineSlug' in row) && !('dayIndex' in row))).toBe(true)
  const bodyWeight = (await probe.table('bodyWeight').toArray()) as Row[]
  expect(bodyWeight).toHaveLength(3)
  probe.close()

  // Reintentar vuelve a fallar sin perder nada: el gate de reintento no esquiva la
  // migración ni toca los datos; el snapshot sigue disponible.
  const logsBefore = logs.length
  store.retry()
  await vi.waitFor(() => expect(logs.length).toBeGreaterThan(logsBefore))
  const retryState = store.getState()
  expect(retryState.status).toBe('error')
  expect(retryState.blocked).toBe(false)
  expect(retryState.error ?? '').toContain(INJECTED_MESSAGE)
  expect(await listSnapshots()).toHaveLength(1)
  const probeAfter = new Dexie(DB_NAME)
  await probeAfter.open()
  expect(probeAfter.verno).toBe(22)
  expect(await canonicalDatabase(probeAfter)).toEqual(originalCanonical)
  probeAfter.close()
})
