// Propósito: Restaurar «Sobrescribir» o «Añadir» en una base de cuenta encola el diff explícito (altas/ediciones y tombstones de lo ausente) con la época de restauración, conserva los datos idénticos y no encola si el gate está apagado.
// Cubre: F150 U3 (C5, S2–S4, diseño §4.2/§5) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/restoreOutbox.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { exportBackup, importBackup, type BackupFile } from '@/data/backup'
import { addBackup } from '@/data/maintenance/restore'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { clearSyncState, closeOpened, openAccountDb } from '../../../helpers/sincronizacion/syncDb'
import { canonicalTableMap } from '../../../helpers/migraciones/migrationCompare'

const OLD = '2024-01-01T08:00:00.000Z'
const T0 = '2026-05-01T09:00:00.000Z'
const T2 = '2026-05-02T10:00:00.000Z'
const STARTED_AT = Date.now()

const isRecent = (value: unknown): boolean => {
  const time = Date.parse(value as string)
  return time >= STARTED_AT && time <= Date.now()
}

type Row = Record<string, unknown>

const workout = (id: number, uid: string, over: Row = {}): Row => ({
  id,
  uid,
  startedAt: T0,
  finishedAt: null,
  routineId: null,
  routineDayId: null,
  localDate: '2026-05-01',
  notes: uid,
  updatedAt: T0,
  ...over,
})

const file = (tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 25,
  exportedAt: T0,
  tables,
})

const outbox = async (db: GymLabDB): Promise<Row[]> =>
  (await db.table('syncOutbox').toArray()) as Row[]
const tombstones = async (db: GymLabDB): Promise<Row[]> =>
  (await db.table('syncTombstones').toArray()) as Row[]

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('restauración con diff explícito en base de cuenta', () => {
  it('«Sobrescribir» encola altas/ediciones y tombstones con la época de restauración y conserva los datos', async () => {
    const db = await openAccountDb()
    const port = createDexieMaintenance(db)
    await db.transaction('rw', [db.workouts, db.bodyWeight], async (tx) => {
      markRestoreTransaction(tx)
      await db.table('workouts').bulkAdd([
        workout(1, 'w-cambia', { notes: 'antes' }),
        workout(2, 'w-sale', { localDate: '2026-05-02' }),
        workout(3, 'w-igual'),
      ])
      await db.table('bodyWeight').add({
        id: 1,
        uid: 'bw-sale',
        localDate: '2026-05-01',
        weightKg: 80,
        createdAt: T0,
        updatedAt: T0,
      })
    })
    await clearSyncState(db)

    const backup = file({
      achievementClaims: [],
      workouts: [
        workout(1, 'w-cambia', { notes: 'restaurado', updatedAt: OLD }),
        workout(4, 'w-nuevo', { localDate: '2026-05-04', updatedAt: OLD }),
        workout(3, 'w-igual'),
      ],
      bodyWeight: [
        {
          id: 1,
          uid: 'bw-nuevo',
          localDate: '2026-05-03',
          weightKg: 70,
          createdAt: OLD,
          updatedAt: OLD,
        },
      ],
    })

    await importBackup(backup, { mode: 'replace' }, { port })

    const restored = await exportBackup(port)
    const expectedTables: Record<string, Row[]> = Object.fromEntries(
      Object.keys(restored.tables).map((name) => [name, [] as Row[]]),
    )
    for (const [name, rows] of Object.entries(backup.tables)) {
      expectedTables[name] = rows as Row[]
    }
    expect(await canonicalTableMap(restored.tables as Record<string, Row[]>)).toEqual(
      await canonicalTableMap(expectedTables),
    )

    const entries = await outbox(db)
    const stones = await tombstones(db)
    const byKey = new Map(entries.map((entry) => [`${entry.tableName}/${entry.recordKey}`, entry]))
    expect([...byKey.keys()].sort()).toEqual(
      [
        'bodyWeight/2026-05-03',
        'bodyWeight/2026-05-01',
        'workouts/w-cambia',
        'workouts/w-nuevo',
        'workouts/w-sale',
      ].sort(),
    )
    const epochs = new Set(entries.map((entry) => entry.clientUpdatedAt))
    expect(epochs.size).toBe(1)
    const epoch = entries[0].clientUpdatedAt
    expect(isRecent(epoch)).toBe(true)
    for (const entry of entries) {
      expect(entry.status).toBe('pending')
      expect(entry.attempts).toBe(0)
      expect(entry.clientUpdatedAt).toBe(epoch)
    }
    expect(byKey.get('workouts/w-cambia')).toMatchObject({ op: 'upsert' })
    expect(byKey.get('workouts/w-nuevo')).toMatchObject({ op: 'upsert' })
    expect(byKey.get('workouts/w-sale')).toMatchObject({ op: 'delete', deletedAt: epoch })
    expect(byKey.get('bodyWeight/2026-05-01')).toMatchObject({
      op: 'delete',
      deletedAt: epoch,
      recordKey: '2026-05-01',
    })
    expect(byKey.get('bodyWeight/2026-05-03')).toMatchObject({ op: 'upsert' })

    const stoneByTable = new Map(stones.map((stone) => [stone.tableName, stone]))
    expect(stones).toHaveLength(2)
    expect(stoneByTable.get('bodyWeight')).toMatchObject({
      recordKey: '2026-05-01',
      deletedAt: epoch,
      data: { localDate: '2026-05-01' },
    })
    expect(stoneByTable.get('workouts')).toMatchObject({
      recordKey: 'w-sale',
      deletedAt: epoch,
    })
  })

  it('«Añadir» encola solo las identidades escritas con la época de restauración', async () => {
    const db = await openAccountDb()
    const port = createDexieMaintenance(db)
    await db.table('workouts').add(workout(1, 'w-local', { updatedAt: T2 }))
    await clearSyncState(db)

    const backup = file({
      workouts: [
        workout(5, 'w-local', { updatedAt: T0 }),
        workout(6, 'w-copia', { localDate: '2026-05-06', updatedAt: OLD }),
      ],
    })
    expect(await addBackup(backup, port)).toEqual({ status: 'added', inserted: 1, updated: 0 })

    const entries = await outbox(db)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      tableName: 'workouts',
      recordKey: 'w-copia',
      op: 'upsert',
      status: 'pending',
    })
    expect(isRecent(entries[0].clientUpdatedAt)).toBe(true)

    // Repetir la misma copia no cambia nada y no genera entradas nuevas.
    await clearSyncState(db)
    expect(await addBackup(backup, port)).toEqual({ status: 'nothing-new' })
    expect(await outbox(db)).toHaveLength(0)
  })

  it('con el gate apagado la restauración no toca la outbox', async () => {
    const db = await openAccountDb()
    const port = createDexieMaintenance(db)
    await db.table('workouts').add(workout(1, 'w-local'))
    await clearSyncState(db)
    setAccountsUiEnabledForTests(false)

    await importBackup(
      file({ workouts: [workout(2, 'w-remoto', { localDate: '2026-05-09' })] }),
      { mode: 'replace' },
      { port },
    )
    expect(await outbox(db)).toHaveLength(0)
    expect(await tombstones(db)).toHaveLength(0)
  })
})
