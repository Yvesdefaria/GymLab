// Propósito: T5 (S2) — R3-001 residual: comprobar que en identityMergeApply una fila fuente con uid pero sin updatedAt no deja filas restauradas sin updatedAt ni pisa contenido más reciente (C7); la fila nueva insertada recibe updatedAt.
// Cubre: verificacion-cuentas-pre-merge T5 / review (e) R3-001 (S2) · Ejecutar: npx vitest run tests/unit/data/cuenta/identityMergeResidualR3001.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { applyIdentityMerge as applyMerge } from '@/data/identityMergeApply'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { installSyncHooks, markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import type { TableRows } from '@/domain/identityMerge'

const OLD = '2025-01-01T08:00:00.000Z'
const STARTED_AT = Date.now()
const opened: GymLabDB[] = []

const openDb = async (name: string): Promise<GymLabDB> => {
  const d = createDb(name)
  applyMigrations(d)
  installSyncHooks(d)
  await d.open()
  opened.push(d)
  return d
}

afterEach(async () => {
  for (const d of opened.splice(0)) {
    d.close()
    await Dexie.delete(d.name)
  }
})

describe('T5 · R3-001 residual en identityMergeApply', () => {
  it('una fuente con uid y sin updatedAt no pisa una fila existente más reciente y el updatedAt queda definido', async () => {
    const target = await openDb('r3001-target')
    await target.transaction('rw', ['workouts', 'profile'], async (tx) => {
      markRestoreTransaction(tx)
      await target.table('workouts').add({
        id: 1,
        uid: 'w-shared',
        startedAt: OLD,
        finishedAt: null,
        routineId: null,
        routineDayId: null,
        localDate: '2025-01-01',
        notes: 'contenido local más reciente',
        updatedAt: OLD,
      } as never)
      await target.table('profile').add({
        id: 1,
        uid: 'profile-local',
        displayName: 'Local',
        weeklyGoal: 3,
        updatedAt: OLD,
      } as never)
    })

    const source: TableRows = {
      workouts: [
        {
          id: 10,
          uid: 'w-shared',
          startedAt: OLD,
          finishedAt: null,
          routineId: null,
          routineDayId: null,
          localDate: '2025-01-01',
          notes: 'contenido de la copia sin hora',
        },
        {
          id: 11,
          uid: 'w-fresh',
          startedAt: OLD,
          finishedAt: null,
          routineId: null,
          routineDayId: null,
          localDate: '2025-02-01',
          notes: 'fila nueva sin updatedAt',
        },
      ],
      profile: [
        {
          id: 10,
          uid: 'profile-source',
          displayName: 'Source',
          weeklyGoal: 5,
        },
      ],
    }

    const result = await applyMerge(createDexieMaintenance(target), source)
    expect(result.status).toBe('merged')
    if (result.status === 'merged') {
      expect(result.counts.workouts).toEqual({ inserted: 1, replaced: 0, kept: 1 })
      expect(result.counts.profile).toEqual({ inserted: 0, replaced: 0, kept: 1 })
    }

    const shared = (await target.table('workouts').get(1)) as Record<string, unknown>
    expect(shared.notes).toBe('contenido local más reciente')
    expect(shared.updatedAt).toBe(OLD)
    expect(typeof shared.updatedAt).toBe('string')

    const fresh = (await target.table('workouts').where('uid').equals('w-fresh').first()) as Record<
      string,
      unknown
    >
    expect(fresh).toBeDefined()
    expect(fresh.uid).toBe('w-fresh')
    expect(typeof fresh.updatedAt).toBe('string')
    expect(Date.parse(fresh.updatedAt as string)).toBeGreaterThanOrEqual(STARTED_AT)

    const profile = (await target.table('profile').get(1)) as Record<string, unknown>
    expect(profile.displayName).toBe('Local')
    expect(profile.uid).toBe('profile-local')
    expect(profile.updatedAt).toBe(OLD)

    const workouts = (await target.table('workouts').toArray()) as Record<string, unknown>[]
    expect(workouts.every((row) => typeof row.updatedAt === 'string')).toBe(true)
  })
})
