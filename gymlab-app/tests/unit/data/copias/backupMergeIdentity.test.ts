// Propósito: F148.5 (b)+(c): un merge sobre una fila existente nunca pierde el uid que la migración v23 le asignó, aunque la copia importada sea anterior a v23.
// Cubre: F148.5
// F148.5 (b)+(c): un merge sobre una fila existente nunca pierde el uid que la
// migración v23 le asignó, aunque la copia importada sea anterior a v23.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { importBackup, type BackupFile } from '@/data/backup'

const OLDER = '2026-12-01T08:00:00.000Z'
const NEWER = '2026-12-02T08:00:00.000Z'

const file = (tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 22,
  exportedAt: '2026-12-12T00:00:00.000Z',
  tables,
})

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}
beforeEach(async () => {
  await reset()
  await db.open()
})
afterEach(reset)

describe('importBackup merge conserva el uid local', () => {
  it('merge: una fila v22 sin uid sobre una fila existente conserva el uid local', async () => {
    await importBackup(
      file({ foods: [{ id: 1, name: 'local', uid: 'local-uid', updatedAt: OLDER }] }),
    )
    await importBackup(
      file({ foods: [{ id: 1, name: 'backup', updatedAt: NEWER }] }),
      { mode: 'merge' },
    )
    expect(await db.table('foods').toArray()).toEqual([
      { id: 1, name: 'backup', uid: 'local-uid', updatedAt: NEWER },
    ])
  })

  it('merge: una fila con uid propio sigue reemplazando como antes', async () => {
    await importBackup(
      file({ foods: [{ id: 1, name: 'local', uid: 'local-uid', updatedAt: OLDER }] }),
    )
    await importBackup(
      file({ foods: [{ id: 1, name: 'backup', uid: 'backup-uid', updatedAt: NEWER }] }),
      { mode: 'merge' },
    )
    expect(await db.table('foods').toArray()).toEqual([
      { id: 1, name: 'backup', uid: 'backup-uid', updatedAt: NEWER },
    ])
  })

  it('merge: una fila por día sin localDate y sin uid conserva el uid existente', async () => {
    await importBackup(
      file({ bodyWeight: [{ id: 9, kg: 70, uid: 'local-uid', updatedAt: OLDER }] }),
    )
    await importBackup(
      file({ bodyWeight: [{ id: 9, kg: 71, updatedAt: NEWER }] }),
      { mode: 'merge' },
    )
    expect(await db.table('bodyWeight').toArray()).toEqual([
      { id: 9, kg: 71, uid: 'local-uid', updatedAt: NEWER },
    ])
  })
})
