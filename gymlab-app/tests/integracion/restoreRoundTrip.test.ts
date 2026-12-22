// Propósito: T3 (S2/S3) — exportar una copia completa de una base v24 poblada y restaurarla con «Sobrescribir» en una base vacía y en una con otros datos deja todas las tablas, filas y campos idénticos (incluidos Blob y claims), y la copia de seguridad previa contiene los datos anteriores completos.
// Cubre: verificacion-cuentas-pre-merge T3 (S2, S3) · Ejecutar: npx vitest run tests/integracion/restoreRoundTrip.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ALL_TABLES, exportBackup, type BackupFile } from '@/data/backup'
import { latestRestoreCopy } from '@/data/migrationSnapshot'
import { restoreBackup } from '@/data/maintenance/restore'
import { db } from '@/data/repositories/dexie/db'
import {
  normalizeTables,
  otherTables,
  PHOTO_BYTES,
  populatedTables,
  seedTables,
} from '../helpers/copias/backupFixture'

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await Dexie.delete('GymLabBackup')
}

beforeEach(reset)
afterEach(reset)

const exportPopulatedSource = async () => {
  await db.open()
  await seedTables(db, populatedTables())
  const exported = await exportBackup()
  // La fuente está realmente poblada: las 30 tablas tienen al menos una fila.
  expect(Object.keys(exported.tables).sort()).toEqual([...ALL_TABLES].sort())
  for (const table of ALL_TABLES) {
    expect((exported.tables[table] ?? []).length, `fuente vacía en ${table}`).toBeGreaterThan(0)
  }
  return exported
}

const clearMainDb = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
}

describe('T3 · ida y vuelta de la copia completa', () => {
  it('restaurar con «Sobrescribir» en una base vacía reproduce todas las tablas, filas, campos y Blob', async () => {
    const source = await exportPopulatedSource()
    await clearMainDb()
    expect(await db.table('workouts').count()).toBe(0)

    const result = await restoreBackup('overwrite', source)
    expect(result.status).toBe('overwritten')

    const restored = await exportBackup()
    expect(await normalizeTables(restored.tables)).toEqual(await normalizeTables(source.tables))

    const photo = (await db.table('progressPhotos').get(1)) as { frontBlob?: Blob; frontUri?: string }
    expect(photo.frontUri).toBe('file:///frente.jpg')
    expect(photo.frontBlob).toBeInstanceOf(Blob)
    expect(Array.from(new Uint8Array(await photo.frontBlob!.arrayBuffer()))).toEqual(PHOTO_BYTES)

    // La copia previa guardada antes de sobrescribir contiene la base vacía en las 30 tablas.
    const safety = await latestRestoreCopy()
    expect(safety).not.toBeNull()
    expect(Object.keys(safety!.tables).sort()).toEqual([...ALL_TABLES].sort())
    for (const table of ALL_TABLES) {
      expect(safety!.tables[table], table).toEqual([])
    }
  })

  it('restaurar con «Sobrescribir» sobre una base con otros datos los reemplaza y guarda antes la copia previa completa', async () => {
    const source = await exportPopulatedSource()
    await clearMainDb()
    await seedTables(db, otherTables())
    const previous = await exportBackup()
    expect(previous.tables.workouts).toHaveLength(1)
    expect(previous.tables.foods).toHaveLength(1)

    const result = await restoreBackup('overwrite', source)
    expect(result.status).toBe('overwritten')

    const restored = await exportBackup()
    expect(await normalizeTables(restored.tables)).toEqual(await normalizeTables(source.tables))
    expect((await db.table('workouts').toArray()).map((row) => (row as { uid: string }).uid)).toEqual([
      'w-uid-1',
    ])

    const safety = await latestRestoreCopy()
    expect(safety).not.toBeNull()
    expect(await normalizeTables(safety!.tables)).toEqual(await normalizeTables(previous.tables))
    expect((safety!.tables.workouts as { notes: string }[])[0]?.notes).toBe('otro teléfono')
    const safetyPhoto = (safety!.tables.progressPhotos as { frontBlob?: Blob }[])[0]
    expect(safetyPhoto?.frontBlob).toBeInstanceOf(Blob)
    expect(Array.from(new Uint8Array(await safetyPhoto!.frontBlob!.arrayBuffer()))).toEqual(PHOTO_BYTES)
  })

  it('el JSON exportable de la copia (sin datos no serializables) también restaura todas las tablas', async () => {
    const source = await exportPopulatedSource()
    const parsed = JSON.parse(JSON.stringify(source)) as BackupFile
    expect(parsed.schemaVersion).toBe(24)
    await clearMainDb()
    await restoreBackup('overwrite', parsed)
    const restored = await exportBackup()
    // El schema real guarda URIs, no Blob: se compara todo el resto de campos.
    const withoutBlob = (tables: Record<string, unknown[]>) => ({
      ...tables,
      progressPhotos: (tables.progressPhotos as Record<string, unknown>[]).map(
        ({ frontBlob: _blob, ...rest }) => rest,
      ),
    })
    expect(await normalizeTables(withoutBlob(restored.tables))).toEqual(
      await normalizeTables(withoutBlob(source.tables)),
    )
  })
})
