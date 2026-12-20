// Propósito: Hallazgos no bloqueantes del review nativo review-1b3578c5e50814c2.
// Cubre: F148.5
// F148.5 (a): hallazgos no bloqueantes del review nativo review-1b3578c5e50814c2.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackupFile } from '@/data/backup'
import * as ms from '@/data/migrationSnapshot'

const STORES = { workouts: 'id, startedAt', bodyWeight: 'id, localDate', meta: 'key' }

const seedOld = async (version: number) => {
  const legacy = new Dexie(ms.APP_DB_NAME)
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

const restoreFile = (n: number): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 24,
  exportedAt: '2026-12-13T10:00:00.000Z',
  tables: { workouts: Array.from({ length: n }, (_, i) => ({ id: i + 1 })) },
})

const reset = async () => {
  await Dexie.delete(ms.APP_DB_NAME)
  await Dexie.delete(ms.BACKUP_DB_NAME)
}

beforeEach(reset)
afterEach(reset)

describe('F1 · metadatos separados del payload', () => {
  it('guarda los metadatos aparte, lista sin filas y carga el payload recién al descargar', async () => {
    await seedOld(22)
    expect(await ms.ensurePreMigrationSnapshot(23)).toBe('created')

    const metas = await ms.listSnapshots()
    expect(metas).toHaveLength(1)
    expect(metas[0]).toMatchObject({
      fromVersion: 22,
      toVersion: 23,
      tableCounts: { workouts: 2, bodyWeight: 1, meta: 1 },
    })
    expect(metas[0]).not.toHaveProperty('tables')

    const raw = new Dexie(ms.BACKUP_DB_NAME)
    await raw.open()
    const storedMeta = await raw.table('snapshots').toArray()
    expect(storedMeta).toHaveLength(1)
    expect(storedMeta[0]).not.toHaveProperty('tables')
    const payload = await raw.table('snapshotTables').toArray()
    expect(payload.map((p) => p.table).sort()).toEqual(['bodyWeight', 'meta', 'workouts'])
    expect(payload.every((p) => Array.isArray(p.rows))).toBe(true)
    raw.close()

    const meta = await ms.latestSnapshotMeta()
    expect(meta?.id).toBe(metas[0].id)
    const file = await ms.loadSnapshotBackupFile(meta!)
    expect(file.schemaVersion).toBe(22)
    expect(file.tables.workouts).toHaveLength(2)
    expect(file.tables.bodyWeight).toEqual([{ id: 1, localDate: '2026-01-01', kg: 80 }])
  })

  it('la copia previa a restaurar también guarda el payload por tabla', async () => {
    await ms.saveRestoreCopy(restoreFile(2))
    const meta = await ms.latestRestoreCopyMeta()
    expect(meta?.tableCounts).toMatchObject({ workouts: 2 })
    expect(meta).not.toHaveProperty('tables')

    const raw = new Dexie(ms.BACKUP_DB_NAME)
    await raw.open()
    const storedMeta = await raw.table('restoreCopies').toArray()
    expect(storedMeta).toHaveLength(1)
    expect(storedMeta[0]).not.toHaveProperty('tables')
    expect(await raw.table('restoreCopyTables').count()).toBe(1)
    raw.close()

    const file = await ms.loadRestoreCopyBackupFile(meta!)
    expect(file.tables.workouts).toHaveLength(2)
  })

  it('actualiza una base de copias v2 real sin perder las copias ni su contenido descargable', async () => {
    const legacy = new Dexie(ms.BACKUP_DB_NAME)
    legacy.version(1).stores({ snapshots: '++id, createdAt, &[fromVersion+toVersion]' })
    legacy.version(2).stores({ restoreCopies: '++id, createdAt' })
    await legacy.open()
    const snapTables = {
      workouts: [
        { id: 1, updatedAt: '2026-01-01T00:00:00.000Z' },
        { id: 2, updatedAt: '2026-01-02T00:00:00.000Z' },
      ],
      meta: [{ key: 'settings', value: '{}' }],
    }
    const copyTables = { workouts: [{ id: 9 }] }
    await legacy.table('snapshots').add({
      fromVersion: 22,
      toVersion: 23,
      createdAt: '2026-12-12T10:00:00.000Z',
      tables: snapTables,
    })
    await legacy.table('restoreCopies').add({
      fromVersion: 24,
      toVersion: 24,
      createdAt: '2026-12-13T10:00:00.000Z',
      tables: copyTables,
    })
    legacy.close()

    const metas = await ms.listSnapshots()
    expect(metas).toHaveLength(1)
    expect(metas[0].tableCounts).toEqual({ workouts: 2, meta: 1 })
    expect((await ms.latestSnapshot())?.tables).toEqual(snapTables)
    expect((await ms.latestRestoreCopy())?.tables).toEqual(copyTables)
    const copyMeta = await ms.latestRestoreCopyMeta()
    expect((await ms.loadRestoreCopyBackupFile(copyMeta!)).tables).toEqual(copyTables)
  })
})

describe('F2 · cuota y rotación', () => {
  it('si falla la escritura de la copia nueva, las copias anteriores quedan intactas', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await seedOld(22)
      expect(await ms.ensurePreMigrationSnapshot(23)).toBe('created')
      expect(await ms.ensurePreMigrationSnapshot(24)).toBe('created')
      expect((await ms.listSnapshots()).map((s) => s.toVersion)).toEqual([23, 24])

      const origPut = IDBObjectStore.prototype.put
      const origDelete = IDBObjectStore.prototype.delete
      let deletedBeforeFail = false
      IDBObjectStore.prototype.delete = function (...args: Parameters<typeof origDelete>) {
        if (this.name === 'snapshots') deletedBeforeFail = true
        return origDelete.apply(this, args)
      }
      IDBObjectStore.prototype.put = function (...args: Parameters<typeof origPut>) {
        if (this.name === 'snapshotTables') throw new Error('cuota')
        return origPut.apply(this, args)
      }
      let outcome: string
      try {
        outcome = await ms.ensurePreMigrationSnapshot(25)
      } finally {
        IDBObjectStore.prototype.put = origPut
        IDBObjectStore.prototype.delete = origDelete
      }

      expect(outcome!).toBe('failed')
      expect(deletedBeforeFail).toBe(true)
      expect((await ms.listSnapshots()).map((s) => s.toVersion)).toEqual([23, 24])
      expect((await ms.latestSnapshot())?.tables.workouts).toHaveLength(2)
    } finally {
      errorSpy.mockRestore()
    }
  })
})

describe('F3 · huella para no reusar una copia vieja', () => {
  it('vuelve a copiar el mismo salto si la base cambió después', async () => {
    await seedOld(22)
    expect(await ms.ensurePreMigrationSnapshot(23)).toBe('created')

    const source = new Dexie(ms.APP_DB_NAME)
    await source.open()
    await source.table('workouts').add({ id: 3, startedAt: '2026-01-03T10:00:00.000Z' })
    source.close()

    expect(await ms.ensurePreMigrationSnapshot(23)).toBe('created')
    const metas = await ms.listSnapshots()
    expect(metas).toHaveLength(1)
    expect(metas[0].tableCounts.workouts).toBe(3)
    expect((await ms.latestSnapshot())?.tables.workouts).toHaveLength(3)

    expect(await ms.ensurePreMigrationSnapshot(23)).toBe('exists')
    expect(await ms.listSnapshots()).toHaveLength(1)
  })
})

describe('F4 · registrar el error original', () => {
  it('logea el error con console.error antes de devolver failed', async () => {
    await seedOld(22)
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const origAdd = IDBObjectStore.prototype.add
    const boom = new Error('sin cuota')
    IDBObjectStore.prototype.add = function (...args: Parameters<typeof origAdd>) {
      if (this.name === 'snapshots') throw boom
      return origAdd.apply(this, args)
    }
    let outcome: string
    try {
      outcome = await ms.ensurePreMigrationSnapshot(23)
    } finally {
      IDBObjectStore.prototype.add = origAdd
    }

    expect(outcome!).toBe('failed')
    expect(errorSpy).toHaveBeenCalled()
    const [message, logged] = errorSpy.mock.calls[0]
    expect(typeof message).toBe('string')
    expect(logged).toBe(boom)
    expect(String(message)).not.toContain('2026-01-01')
    errorSpy.mockRestore()
  })
})

// Cierre pre-push S2 (decisión del usuario 2026-12-18): consistencia sobre memoria. La copia
// previa lee todas las tablas de origen en UNA transacción de lectura; leer por tramos bajaría
// el pico de memoria pero podría dejar una copia incoherente. Límite conocido: con muchas
// fotos el pico de memoria es el tamaño de la base.
describe('S2 · la copia previa lee el origen en una sola transacción', () => {
  it('abre exactamente una transacción de lectura sobre todas las tablas de la base de origen', async () => {
    await seedOld(22)
    const spy = vi.spyOn(Dexie.prototype, 'transaction')
    const probe = new Dexie('table-proto-probe')
    probe.version(1).stores({ t: 'id' })
    let tableProto: object = probe.table('t')
    while (!Object.prototype.hasOwnProperty.call(tableProto, 'toArray')) {
      tableProto = Object.getPrototypeOf(tableProto) as object
    }
    const origToArray = (tableProto as { toArray: (...args: unknown[]) => Promise<unknown> })
      .toArray
    const reads: Array<{ table: string; tx: unknown }> = []
    const toArraySpy = vi
      .spyOn(tableProto as { toArray: (...args: unknown[]) => Promise<unknown> }, 'toArray')
      .mockImplementation(function (this: { name: string }, ...args: unknown[]) {
        reads.push({ table: this.name, tx: Dexie.currentTransaction })
        return origToArray.apply(this, args)
      })
    try {
      expect(await ms.ensurePreMigrationSnapshot(23)).toBe('created')
      const sourceCalls = spy.mock.contexts
        .map((ctx, i) => ({ ctx: ctx as Dexie, args: spy.mock.calls[i] as unknown[] }))
        .filter(({ ctx }) => ctx.name === ms.APP_DB_NAME)
      expect(sourceCalls).toHaveLength(1)
      const [mode, tables] = sourceCalls[0].args as [string, { name: string }[]]
      expect(mode).toBe('r')
      expect(tables.map((t) => t.name).sort()).toEqual(['bodyWeight', 'meta', 'workouts'])

      // S15: las lecturas ocurren dentro de la transacción (no alcanza con abrirla).
      expect(reads.map((r) => r.table).sort()).toEqual(['bodyWeight', 'meta', 'workouts'])
      expect(reads.every((r) => r.tx !== null && r.tx !== undefined)).toBe(true)
      expect(new Set(reads.map((r) => r.tx)).size).toBe(1)
      expect((reads[0].tx as { mode?: string }).mode).toBe('readonly')
    } finally {
      toArraySpy.mockRestore()
      spy.mockRestore()
    }
  })
})
