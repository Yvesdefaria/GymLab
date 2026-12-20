// Propósito: La copia previa a «Sobrescribir» se guarda dentro de la app (no depende del menú de compartir): queda solo la última, no toca las copias previas a una actualización y el reset de fábrica la borra junto con ellas.
// Cubre: keep the pre-overwrite copy inside the app
// La copia previa a «Sobrescribir» se guarda dentro de la app (no depende del menú de
// compartir): queda solo la última, no toca las copias previas a una actualización y el
// reset de fábrica la borra junto con ellas.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import type { BackupFile } from '@/data/backup'
import {
  BACKUP_DB_NAME,
  deleteAllSnapshots,
  latestRestoreCopy,
  listSnapshots,
  saveRestoreCopy,
} from '@/data/migrationSnapshot'

const file = (n: number): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 24,
  exportedAt: '2026-12-13T10:00:00.000Z',
  tables: { workouts: Array.from({ length: n }, (_, i) => ({ id: i + 1 })) },
})

afterEach(async () => {
  await Dexie.delete(BACKUP_DB_NAME)
})

describe('copia previa a restaurar', () => {
  it('sin copia guardada devuelve null', async () => {
    expect(await latestRestoreCopy()).toBeNull()
  })

  it('guarda la copia y queda solo la última', async () => {
    await saveRestoreCopy(file(1))
    await saveRestoreCopy(file(3))
    const copy = await latestRestoreCopy()
    expect(copy?.tables.workouts).toHaveLength(3)
    expect(copy?.fromVersion).toBe(24)
    const raw = new Dexie(BACKUP_DB_NAME)
    await raw.open()
    expect(await raw.table('restoreCopies').count()).toBe(1)
    raw.close()
  })

  it('una base de copias que ya existía (con copias previas a actualizar) las conserva', async () => {
    const old = new Dexie(BACKUP_DB_NAME)
    old.version(1).stores({ snapshots: '++id, createdAt, &[fromVersion+toVersion]' })
    await old.open()
    await old.table('snapshots').add({ fromVersion: 22, toVersion: 24, createdAt: 'x', tables: {} })
    old.close()
    await saveRestoreCopy(file(1))
    expect(await listSnapshots()).toHaveLength(1)
    expect(await latestRestoreCopy()).not.toBeNull()
  })

  it('el reset de fábrica la borra', async () => {
    await saveRestoreCopy(file(1))
    await deleteAllSnapshots()
    expect(await latestRestoreCopy()).toBeNull()
  })
})
