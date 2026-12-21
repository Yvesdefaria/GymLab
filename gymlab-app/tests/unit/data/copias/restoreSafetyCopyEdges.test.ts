// Propósito: Regresiones del verificador independiente (riesgo item 1): la copia previa a «Sobrescribir» dentro de la app (GymLabBackup v2).
// Cubre: pin the in-app pre-overwrite copy behaviour
// Regresiones del verificador independiente (riesgo item 1): la copia previa a
// «Sobrescribir» dentro de la app (GymLabBackup v2).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, expect, it } from 'vitest'
import { importBackup, parseBackup, type BackupFile } from '@/data/backup'
import { defaultRestoreDeps, restoreBackup } from '@/data/maintenance/restore'
import { db } from '@/data/repositories/dexie/db'
import {
  APP_DB_NAME,
  BACKUP_DB_NAME,
  exportInstalledDatabase,
  latestRestoreCopy,
  latestSnapshot,
  listSnapshots,
  saveRestoreCopy,
  snapshotToBackupFile,
} from '@/data/migrationSnapshot'

const OLD = '2026-01-01T00:00:00.000Z'
const file = (tables: Record<string, unknown[]> = {}): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 24,
  exportedAt: OLD,
  tables,
})
const workout = (id: number) => ({
  id,
  uid: `w${id}`,
  startedAt: OLD,
  finishedAt: OLD,
  routineId: null,
  routineDayId: null,
  localDate: '2026-01-01',
  notes: `w${id}`,
  updatedAt: OLD,
})

afterEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(APP_DB_NAME)
  await Dexie.delete(BACKUP_DB_NAME)
})

it('guarda aunque otra pestaña tenga abierta la base de copias v1, y conserva sus copias', async () => {
  const old = new Dexie(BACKUP_DB_NAME)
  old.version(1).stores({ snapshots: '++id, createdAt, &[fromVersion+toVersion]' })
  await old.open()
  await old.table('snapshots').add({ fromVersion: 21, toVersion: 22, createdAt: OLD, tables: {} })
  await expect(saveRestoreCopy(file({ workouts: [workout(1)] }))).resolves.toBeUndefined()
  expect(await listSnapshots()).toHaveLength(1)
  expect(await latestSnapshot()).not.toBeNull()
  expect(await latestRestoreCopy()).not.toBeNull()
})

it('si guardar la copia falla de verdad, no se sobrescribe y los datos quedan intactos', async () => {
  await db.open()
  await db.workouts.add(workout(3) as never)
  const before = JSON.stringify(await db.workouts.toArray())
  const uncloneable = { ...file(), tables: { workouts: [{ id: 9, bad: () => 1 }] } } as unknown as BackupFile
  const result = await restoreBackup('overwrite', file({ workouts: [workout(1)] }), {
    ...defaultRestoreDeps,
    exportCurrent: async () => uncloneable,
  })
  expect(result).toEqual({ status: 'safety-copy-failed' })
  expect(JSON.stringify(await db.workouts.toArray())).toBe(before)
})

it('un guardado fallido no borra la copia anterior', async () => {
  await saveRestoreCopy(file({ workouts: [workout(1), workout(2)] }))
  await expect(
    saveRestoreCopy({ ...file(), tables: { workouts: [() => 1] } } as unknown as BackupFile),
  ).rejects.toBeTruthy()
  expect((await latestRestoreCopy())?.tables.workouts).toHaveLength(2)
})

it('la copia descargable se lee y devuelve los datos al sobrescribir con ella', async () => {
  await db.open()
  await db.workouts.add(workout(7) as never)
  await saveRestoreCopy(await exportInstalledDatabase())
  const parsed = parseBackup(JSON.stringify(snapshotToBackupFile((await latestRestoreCopy())!)))
  expect(parsed).not.toBeNull()
  await db.workouts.clear()
  await importBackup(parsed!, { mode: 'replace' })
  expect((await db.workouts.toArray()).map((row) => row.id)).toEqual([7])
})
