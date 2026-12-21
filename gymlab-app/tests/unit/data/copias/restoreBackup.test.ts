// Propósito: Restaurar una copia eligiendo «Sobrescribir» (antes guarda una copia de los datos actuales) o «Añadir» (motor de identidad: sin duplicar ni pisar registros ajenos).
// Cubre: F150.2 Q6
// Motor de identidad, Task 4 (F150.2 Q6/Q7 + C5): restaurar una copia eligiendo
// «Sobrescribir» (antes guarda una copia de los datos actuales) o «Añadir» (motor de
// identidad: sin duplicar ni pisar registros ajenos). Copias sin uid: solo sobrescribir.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { ALL_TABLES, type BackupFile } from '@/data/backup'
import { addBackup, canAddBackup, defaultRestoreDeps, restoreBackup } from '@/data/maintenance/restore'

const OLD = '2026-01-01T00:00:00.000Z'

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}
beforeEach(async () => {
  await reset()
  await db.open()
})
afterEach(reset)

const file = (tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: 24,
  exportedAt: OLD,
  tables,
})
const workout = (id: number, uid: string) => ({
  id,
  uid,
  startedAt: OLD,
  finishedAt: OLD,
  routineId: null,
  routineDayId: null,
  localDate: '2026-01-01',
  notes: uid,
  updatedAt: OLD,
})

const tablePrototype = (table: object) => {
  let proto = table
  while (!Object.prototype.hasOwnProperty.call(proto, 'toArray')) {
    const next = Object.getPrototypeOf(proto)
    if (!next) throw new Error('no se encontró toArray en la tabla')
    proto = next
  }
  return proto as { toArray: (...args: unknown[]) => Promise<unknown> }
}

const seedLocal = async () => {
  await db.transaction('rw', db.workouts, async (tx) => {
    markRestoreTransaction(tx)
    await db.workouts.add(workout(1, 'w-local') as never)
  })
}

describe('canAddBackup', () => {
  it('una copia con uid en todas las filas sincronizables se puede añadir', () => {
    expect(canAddBackup(file({ workouts: [workout(1, 'a')], meta: [{ key: 'x', value: '1' }] }))).toBe(true)
  })
  it('una copia con alguna fila sin uid (versión anterior) solo se puede sobrescribir', () => {
    expect(canAddBackup(file({ workouts: [{ ...workout(1, 'a'), uid: undefined }] }))).toBe(false)
  })
})

describe('addBackup', () => {
  it('añadir la misma copia dos veces no duplica nada', async () => {
    await seedLocal()
    const copy = file({ workouts: [workout(1, 'w-copia')] })
    expect(await addBackup(copy)).toEqual({ status: 'added', inserted: 1, updated: 0 })
    expect(await addBackup(copy)).toEqual({ status: 'nothing-new' })
    expect((await db.workouts.toArray()).map(({ uid }) => uid).sort()).toEqual(['w-copia', 'w-local'])
  })

  it('una copia de otro teléfono con ids que chocan no pisa los registros de aquí', async () => {
    await seedLocal()
    await addBackup(file({ workouts: [workout(1, 'w-otro-telefono')] }))
    const local = await db.workouts.where('uid').equals('w-local').first()
    expect(local).toMatchObject({ id: 1, notes: 'w-local' })
  })

  it('una copia sin uid no cambia nada y pide sobrescribir', async () => {
    await seedLocal()
    const result = await addBackup(file({ workouts: [{ ...workout(5, 'x'), uid: undefined }] }))
    expect(result).toEqual({ status: 'needs-overwrite' })
    expect(await db.workouts.count()).toBe(1)
  })

  it('una copia que no encaja (relación rota) no cambia nada', async () => {
    await seedLocal()
    const result = await addBackup(
      file({ workoutSets: [{ id: 1, uid: 's', workoutId: 99, exerciseId: 5, setNumber: 1, weightKg: 1, reps: 1, completed: true }] }),
    )
    expect(result).toEqual({ status: 'blocked' })
    expect(await db.workoutSets.count()).toBe(0)
  })
})

describe('restoreBackup', () => {
  const deps = () => ({
    exportCurrent: vi.fn(async () => file({})),
    saveCopy: vi.fn(async () => {}),
    overwrite: vi.fn(async () => 7),
    add: vi.fn(async () => ({ status: 'added' as const, inserted: 2, updated: 1 })),
  })

  it('sobrescribir guarda primero dentro de la app una copia de los datos actuales', async () => {
    const d = deps()
    const order: string[] = []
    d.saveCopy.mockImplementation(async () => void order.push('save'))
    d.overwrite.mockImplementation(async () => {
      order.push('overwrite')
      return 7
    })
    expect(await restoreBackup('overwrite', file({}), d)).toEqual({ status: 'overwritten', count: 7 })
    expect(order).toEqual(['save', 'overwrite'])
  })

  it('si la copia de seguridad previa falla, no sobrescribe nada', async () => {
    const d = deps()
    d.saveCopy.mockRejectedValue(new Error('sin espacio'))
    expect(await restoreBackup('overwrite', file({}), d)).toEqual({ status: 'safety-copy-failed' })
    expect(d.overwrite).not.toHaveBeenCalled()
  })

  it('la copia previa a sobrescribir lee todas las tablas en una sola transacción', async () => {
    const saved: BackupFile[] = []
    const reads: Array<{ table: string; tx: unknown }> = []
    const proto = tablePrototype(db.table('meta'))
    const origToArray = proto.toArray
    const spy = vi.spyOn(proto, 'toArray').mockImplementation(
      function (this: { name: string }, ...args: unknown[]) {
        reads.push({ table: this.name, tx: Dexie.currentTransaction })
        return origToArray.apply(this, args)
      },
    )
    try {
      const d = {
        ...defaultRestoreDeps,
        saveCopy: vi.fn(async (backup: BackupFile) => {
          saved.push(backup)
        }),
        overwrite: vi.fn(async () => 5),
      }
      expect(await restoreBackup('overwrite', file({}), d)).toEqual({ status: 'overwritten', count: 5 })

      expect(saved).toHaveLength(1)
      expect(saved[0].app).toBe('GymLab')
      expect(saved[0].version).toBe(1)
      expect(saved[0].exportedAt).toEqual(expect.any(String))
      expect(Object.keys(saved[0].tables).sort()).toEqual([...ALL_TABLES].sort())
      expect(reads.map((r) => r.table).sort()).toEqual([...ALL_TABLES].sort())
      expect(reads.every((r) => r.tx !== null && r.tx !== undefined)).toBe(true)
      expect(new Set(reads.map((r) => r.tx)).size).toBe(1)
    } finally {
      spy.mockRestore()
    }
  })

  it('añadir no descarga nada y usa el motor', async () => {
    const d = deps()
    expect(await restoreBackup('add', file({}), d)).toEqual({ status: 'added', inserted: 2, updated: 1 })
    expect(d.saveCopy).not.toHaveBeenCalled()
    expect(d.overwrite).not.toHaveBeenCalled()
  })
})
