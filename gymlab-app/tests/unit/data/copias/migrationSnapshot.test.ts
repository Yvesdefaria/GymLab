// Propósito: Copia automática de la base antes de cualquier migración de esquema.
// Cubre: F148.5
// F148.5 (a): copia automática de la base antes de cualquier migración de esquema.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  APP_DB_NAME,
  BACKUP_DB_NAME,
  ensurePreMigrationSnapshot,
  exportInstalledDatabase,
  latestSnapshot,
  listSnapshots,
} from '@/data/migrationSnapshot'
import { db } from '@/data/repositories/dexie/db'

const STORES = { workouts: 'id, startedAt', bodyWeight: 'id, localDate', meta: 'key' }

const seedOld = async (version: number) => {
  const legacy = new Dexie(APP_DB_NAME)
  legacy.version(version).stores(STORES)
  await legacy.open()
  await legacy.table('workouts').bulkAdd([
    { id: 1, startedAt: '2026-01-01T10:00:00.000Z' },
    { id: 2, startedAt: '2026-01-02T10:00:00.000Z' },
  ])
  await legacy.table('bodyWeight').add({ id: 1, localDate: '2026-01-01', kg: 80 })
  await legacy.table('meta').add({ key: 'settings', value: '{}' })
  legacy.close()
}

const readOld = async () => {
  const handle = new Dexie(APP_DB_NAME)
  await handle.open()
  const out = {
    version: handle.verno,
    workouts: await handle.table('workouts').toArray(),
    bodyWeight: await handle.table('bodyWeight').toArray(),
  }
  handle.close()
  return out
}

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(APP_DB_NAME)
  await Dexie.delete(BACKUP_DB_NAME)
}

beforeEach(reset)
afterEach(reset)

describe('ensurePreMigrationSnapshot', () => {
  it('copia todas las tablas de una base vieja sin tocar el original', async () => {
    await seedOld(22)
    expect(await ensurePreMigrationSnapshot(23)).toBe('created')
    const snap = await latestSnapshot()
    expect(snap?.fromVersion).toBe(22)
    expect(snap?.toVersion).toBe(23)
    expect(snap?.tables.workouts).toHaveLength(2)
    expect(snap?.tables.bodyWeight).toEqual([{ id: 1, localDate: '2026-01-01', kg: 80 }])
    expect(snap?.tables.meta).toEqual([{ key: 'settings', value: '{}' }])
    const after = await readOld()
    expect(after.version).toBe(22)
    expect(after.workouts).toHaveLength(2)
  })

  it('sin base instalada no hace nada ni crea la base', async () => {
    expect(await ensurePreMigrationSnapshot(23)).toBe('none')
    expect(await Dexie.exists(APP_DB_NAME)).toBe(false)
    expect(await listSnapshots()).toEqual([])
  })

  it('una base ya en la versión objetivo no genera copia', async () => {
    await seedOld(23)
    expect(await ensurePreMigrationSnapshot(23)).toBe('none')
    expect(await listSnapshots()).toEqual([])
  })

  it('repetir el mismo salto no duplica la copia', async () => {
    await seedOld(22)
    await ensurePreMigrationSnapshot(23)
    expect(await ensurePreMigrationSnapshot(23)).toBe('exists')
    expect(await listSnapshots()).toHaveLength(1)
  })

  it('dos arranques simultáneos guardan una sola copia del mismo salto', async () => {
    await seedOld(22)
    const outcomes = await Promise.all([ensurePreMigrationSnapshot(23), ensurePreMigrationSnapshot(23)])
    expect([...outcomes].sort()).toEqual(['created', 'exists'])
    expect(await listSnapshots()).toHaveLength(1)
  })

  it('conserva solo las dos copias más recientes', async () => {
    await seedOld(22)
    await ensurePreMigrationSnapshot(23)
    await ensurePreMigrationSnapshot(24)
    await ensurePreMigrationSnapshot(25)
    const snaps = await listSnapshots()
    expect(snaps.map((s) => s.toVersion)).toEqual([24, 25])
  })

  it('si no puede escribir la copia devuelve failed y el original queda intacto', async () => {
    await seedOld(22)
    const broken = new Dexie(BACKUP_DB_NAME)
    // Clave obligatoria sin autoincremento: el `add` de la copia (sin id) falla de verdad.
    broken.version(1).stores({ snapshots: 'id' })
    await broken.open()
    broken.close()
    expect(await ensurePreMigrationSnapshot(23)).toBe('failed')
    const after = await readOld()
    expect(after.version).toBe(22)
    expect(after.workouts).toHaveLength(2)
  })
})

describe('versión objetivo', () => {
  it('db.verno da la versión declarada sin abrir la base', () => {
    expect(db.isOpen()).toBe(false)
    expect(db.verno).toBeGreaterThanOrEqual(22)
    expect(db.isOpen()).toBe(false)
  })
})

describe('exportInstalledDatabase', () => {
  it('exporta la base instalada en formato de backup sin migrarla', async () => {
    await seedOld(22)
    const file = await exportInstalledDatabase()
    expect(file.app).toBe('GymLab')
    expect(file.version).toBe(1)
    expect(file.schemaVersion).toBe(22)
    expect(file.tables.workouts).toHaveLength(2)
    expect((await readOld()).version).toBe(22)
  })

  it('sin base instalada devuelve un backup vacío y no crea la base', async () => {
    const file = await exportInstalledDatabase()
    expect(file).toMatchObject({ app: 'GymLab', version: 1, schemaVersion: 0, tables: {} })
    expect(await Dexie.exists(APP_DB_NAME)).toBe(false)
  })
})

