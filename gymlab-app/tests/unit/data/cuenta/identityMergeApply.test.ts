// Propósito: Aplica el plan en UNA transacción sobre la base destino.
// Cubre: apply identity merges in a single transaction
// Motor de identidad, Task 3: aplica el plan en UNA transacción sobre la base destino.
// Con bloqueantes no escribe nada; una falla a mitad deja el destino intacto; verifica
// conteos, reconstruye los PRs y conserva `updatedAt` (son los mismos registros).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks, markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { applyIdentityMerge as applyMerge, readMergeSource, type ApplyMergeOptions } from '@/data/identityMergeApply'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { EXCLUDED_TABLES, MERGED_TABLES, type TableRows } from '@/domain/identityMerge'
import { ALL_TABLES } from '@/data/backup'
import { SYNC_STATE_TABLES } from '@/domain/sync'

const applyIdentityMerge = (
  target: GymLabDB,
  source: TableRows,
  options?: ApplyMergeOptions,
) => applyMerge(createDexieMaintenance(target), source, options)

const OLD = '2026-01-01T00:00:00.000Z'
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

const workout = (id: number, uid: string) => ({
  id,
  uid,
  startedAt: OLD,
  finishedAt: OLD,
  routineId: null,
  routineDayId: null,
  localDate: '2026-01-01',
  notes: '',
  updatedAt: OLD,
})
const set = (id: number, uid: string, workoutId: number, weightKg: number) => ({
  id,
  uid,
  workoutId,
  exerciseId: 5,
  setNumber: 1,
  weightKg,
  reps: 5,
  completed: true,
  updatedAt: OLD,
})

const source = (): TableRows => ({
  workouts: [workout(1, 'w-src')],
  workoutSets: [set(1, 's-src', 1, 100)],
  supplements: [{ id: 1, uid: 'sup', name: 'creatina', localDate: '2026-01-01', updatedAt: OLD }],
})

const seedTarget = async (d: GymLabDB) => {
  await d.table('workouts').add(workout(1, 'w-dst'))
  await d.table('workoutSets').add(set(1, 's-dst', 1, 60))
}

describe('applyIdentityMerge', () => {
  it('fusiona, remapea, conserva updatedAt y reconstruye los PRs', async () => {
    const target = await openDb('merge-target')
    await seedTarget(target)
    const result = await applyIdentityMerge(target, source())
    expect(result).toMatchObject({ status: 'merged', detached: 0 })
    const workouts = await target.table('workouts').orderBy('id').toArray()
    expect(workouts.map(({ id, uid }) => [id, uid])).toEqual([
      [1, 'w-dst'],
      [2, 'w-src'],
    ])
    expect(workouts[1].updatedAt).toBe(OLD)
    const sets = await target.table('workoutSets').orderBy('id').toArray()
    expect(sets.map(({ uid, workoutId }) => [uid, workoutId])).toEqual([
      ['s-dst', 1],
      ['s-src', 2],
    ])
    const prs = await target.table('prs').toArray()
    expect(prs).toHaveLength(1)
    expect(prs[0]).toMatchObject({ exerciseId: 5, reps: 5, weightKg: 100 })
  })

  it('con bloqueantes no escribe nada', async () => {
    const target = await openDb('merge-target')
    await seedTarget(target)
    const result = await applyIdentityMerge(target, { ...source(), workoutSets: [set(2, 's-huerfana', 99, 10)] })
    expect(result).toEqual({ status: 'blocked', blockers: ['workoutSets s-huerfana: falta workouts 99'] })
    expect(await target.table('workouts').count()).toBe(1)
    expect(await target.table('supplements').count()).toBe(0)
  })

  it('una falla a mitad deja el destino intacto', async () => {
    const target = await openDb('merge-target')
    await seedTarget(target)
    await expect(
      applyIdentityMerge(target, source(), {
        afterTableWritten: (table) => {
          if (table === 'workoutSets') throw new Error('falla inyectada')
        },
      }),
    ).rejects.toThrow('falla inyectada')
    expect(await target.table('workouts').count()).toBe(1)
    expect(await target.table('workoutSets').count()).toBe(1)
    expect(await target.table('prs').count()).toBe(0)
  })

  it('repetir la fusión no duplica nada', async () => {
    const target = await openDb('merge-target')
    await seedTarget(target)
    await applyIdentityMerge(target, source())
    const again = await applyIdentityMerge(target, source())
    expect(again).toMatchObject({ status: 'merged' })
    if (again.status === 'merged') {
      for (const c of Object.values(again.counts)) expect(c.inserted + c.replaced).toBe(0)
    }
    expect(await target.table('workouts').count()).toBe(2)
    expect(await target.table('workoutSets').count()).toBe(2)
    expect(await target.table('supplements').count()).toBe(1)
  })

  it('lee la fuente desde otra base real (la anónima) sin modificarla', async () => {
    const anon = await openDb('merge-source')
    await anon.table('workouts').add(workout(1, 'w-src'))
    await anon.table('workoutSets').add(set(1, 's-src', 1, 100))
    const target = await openDb('merge-target')
    const result = await applyIdentityMerge(target, await readMergeSource(createDexieMaintenance(anon)))
    expect(result).toMatchObject({ status: 'merged' })
    expect(await target.table('workoutSets').count()).toBe(1)
    expect(await anon.table('workouts').count()).toBe(1)
  })

  it('aplica los borrados de una rutina reemplazada antes de escribir su nueva versión', async () => {
    const target = await openDb('merge-target')
    const NEW = '2026-06-01T00:00:00.000Z'
    // Sembrado como restauración: los hooks no re-estampan `updatedAt` con la fecha actual.
    await target.transaction('rw', ['routines', 'routineDays', 'routineItems'], async (tx) => {
      markRestoreTransaction(tx)
      await target.table('routines').add({ id: 10003, slug: 'mia', title: 'Mía', isCustom: true, uid: 'r-mia', updatedAt: OLD })
      await target.table('routineDays').add({ id: 10010, routineId: 10003, dayIndex: 0, name: 'Vieja', uid: 'd-gen1', updatedAt: OLD })
      await target.table('routineItems').add({ id: 10020, routineDayId: 10010, exerciseId: 5, uid: 'i-gen1', updatedAt: OLD })
    })
    const result = await applyIdentityMerge(target, {
      routines: [{ id: 10000, slug: 'mia', title: 'Mía', isCustom: true, uid: 'r-mia', updatedAt: NEW }],
      routineDays: [{ id: 10000, routineId: 10000, dayIndex: 0, name: 'Nueva', uid: 'd-gen2', updatedAt: NEW }],
      routineItems: [{ id: 10000, routineDayId: 10000, exerciseId: 6, uid: 'i-gen2', updatedAt: NEW }],
    })
    expect(result).toMatchObject({ status: 'merged' })
    const days = await target.table('routineDays').where('routineId').equals(10003).toArray()
    expect(days.map(({ name }) => name)).toEqual(['Nueva'])
    const items = await target.table('routineItems').toArray()
    expect(items.map(({ uid, routineDayId }) => [uid, routineDayId])).toEqual([['i-gen2', days[0].id]])
  })

  it('al ampliar el plan del mismo intento, dos cambios del mismo registro se funden y los distintos se conservan', async () => {
    const target = await openDb('merge-plan-append')
    const NEW = '2026-06-01T00:00:00.000Z'
    const planKey = 'legacyLinkUploadPlanTest'
    const barrier = (appendPlan: boolean) => ({
      legacyLinkBarrier: { attemptId: 'attempt-1', appendPlan },
      persistSyncPlanKey: planKey,
      skipSyncEnqueue: true,
      collectSyncChanges: true,
    })
    const weight = (id: number, localDate: string, updatedAt: string) => ({
      id,
      uid: `bw-${localDate}`,
      localDate,
      weightKg: 80,
      createdAt: updatedAt,
      updatedAt,
    })
    const first = await applyIdentityMerge(
      target,
      { workouts: [workout(1, 'w-1')], bodyWeight: [weight(1, '2026-01-01', OLD)] },
      barrier(false),
    )
    expect(first).toMatchObject({ status: 'merged' })
    const second = await applyIdentityMerge(
      target,
      {
        workouts: [{ ...workout(1, 'w-1'), updatedAt: NEW }],
        bodyWeight: [weight(2, '2026-01-02', NEW)],
      },
      barrier(true),
    )
    expect(second).toMatchObject({ status: 'merged' })
    const row = (await target.table('syncState').get(planKey)) as
      | { legacyLinkUploadPlan?: { attemptId?: string; changes?: Array<{ tableName?: string; recordKey?: string; clientUpdatedAt?: string }> } }
      | undefined
    const plan = row?.legacyLinkUploadPlan
    expect(plan?.attemptId).toBe('attempt-1')
    const changes = plan?.changes ?? []
    expect(changes.map((c) => `${c.tableName}:${c.recordKey}`).sort()).toEqual([
      'bodyWeight:2026-01-01',
      'bodyWeight:2026-01-02',
      'workouts:w-1',
    ])
    expect(changes.find((c) => c.recordKey === 'w-1')?.clientUpdatedAt).toBe(NEW)
  })


})

describe('cobertura del motor', () => {
  it('cada tabla del backup (y de la base real) se fusiona o se excluye a propósito, nunca las dos', async () => {
    const merged = new Set<string>(MERGED_TABLES)
    const excluded = new Set<string>(EXCLUDED_TABLES)
    for (const t of ALL_TABLES) expect(merged.has(t) !== excluded.has(t), t).toBe(true)
    expect(merged.size + excluded.size).toBe(ALL_TABLES.length)
    const real = await openDb('merge-coverage')
    expect(real.tables.map(({ name }) => name).sort()).toEqual(
      [...ALL_TABLES, ...SYNC_STATE_TABLES].sort(),
    )
  })
})

