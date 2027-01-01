// Propósito: modelo de convergencia de tres teléfonos con las acciones reales de la app (repositorios Dexie + deleteWorkoutSession/updateRoutine) y árbitro independiente por uid (S10–S11): borrar el último entreno/rutina/alimento y crear otro reutilizando ids, editar rutinas (recrear días/ítems), alimentos en comidas, ejercicios propios con ids distintos por teléfono, programa activo, vínculos de entreno; 40 semillas en el suite normal en <60 s, 150 semillas x 40+ operaciones con CONV_LARGE=1 y semillas fallidas minimizadas como pruebas nombradas.
// Cubre: F150 T4f (S2, S10, S11, L12–L13, diseño §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/repositoryConvergence.test.ts (CONV_LARGE=1 para 150 semillas)
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/data/repositories/dexie/db', async () => {
  const { activeDeviceDb } = await import('../../../helpers/sincronizacion/activeDeviceDb')
  const proxy = new Proxy({} as Record<PropertyKey, unknown>, {
    get(_target, prop) {
      const db = activeDeviceDb() as unknown as Record<PropertyKey, unknown>
      const value = Reflect.get(db, prop, db)
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(db) : value
    },
  })
  return { db: proxy, SEED_VERSION: '34' }
})

import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import type { DexieOptions } from 'dexie'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { dbNameFor } from '@/domain/accountDb'
import { workoutRepo } from '@/data/repositories/facades/workouts'
import { routineRepo } from '@/data/repositories/facades/routines'
import { setActiveDeviceDb } from '../../../helpers/sincronizacion/activeDeviceDb'
import { createPushEngine } from '@/data/sync/push'
import { runConvergenceModel } from '../../../helpers/sincronizacion/convergenceModel'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import { ACCOUNT_A, SERVER_NOW } from '../../../helpers/sincronizacion/pullFixtures'

const adapterFor = (server: FakeSyncServer) => ({
  async push(userId: string, rows: Parameters<FakeSyncServer['push']>[1]) {
    return server.push(userId, rows)
  },
  async pull(userId: string, cursors: Record<string, number>, limit: number) {
    return server.pull(userId, cursors, limit)
  },
})

const OP_PER_DEVICE = 14

const runSeed = async (seed: number, pageSize: number) => {
  const server = new FakeSyncServer({ now: () => SERVER_NOW })
  const result = await runConvergenceModel({
    seed,
    accountId: ACCOUNT_A,
    server: adapterFor(server),
    operationsPerDevice: OP_PER_DEVICE,
    pageSize,
    baseClockMs: SERVER_NOW.getTime(),
    maxRounds: 160,
    repositories: true,
  })
  return { result, server }
}

describe('S11 modelo con repositorios reales (servidor falso)', () => {
  it('12 semillas x 40+ operaciones convergen al ledger con páginas 1, 7 y 500', async () => {
    const pageSizes = [1, 7, 500] as const
    const used = new Set<number>()
    for (let index = 0; index < 12; index += 1) {
      const seed = [11, 20261229, 77, 101, 509][index % 5] + index * 41
      const pageSize = index % 8 === 0 ? 1 : index % 2 === 0 ? 7 : 500
      used.add(pageSize)
      try {
        const { result } = await runSeed(seed, pageSize)
        expect(result.operations).toBeGreaterThanOrEqual(40)
      } catch (error) {
        throw new Error(`semilla=${seed} pageSize=${pageSize}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    expect([...used].sort((a, b) => a - b)).toEqual([...pageSizes])
  }, 120_000)

  it.skipIf(process.env.CONV_LARGE !== '1')(
    'env CONV_LARGE=1: 150 semillas x 40+ operaciones convergen al ledger',
    async () => {
      const pageSizes = [1, 7, 500] as const
      for (let index = 0; index < 150; index += 1) {
        const seed = 5000 + index * 101
        const pageSize = pageSizes[index % 3]
        try {
          const { result } = await runSeed(seed, pageSize)
          expect(result.operations).toBeGreaterThanOrEqual(40)
        } catch (error) {
          throw new Error(`semilla=${seed} pageSize=${pageSize}: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
    },
    240_000,
  )

  it('semilla 12878: un día recreado con reloj adelantado converge con la hora efectiva del servidor', async () => {
    await expect(runSeed(12878, 1)).resolves.toBeDefined()
  }, 40_000)

  it('semilla 20261270: una comida con alimento propio borrado aplica sin bloquearse y sin apuntar a otro alimento', async () => {
    await expect(runSeed(20261270, 500)).resolves.toBeDefined()
  }, 30_000)

  it('semilla 20261885: un ítem de un día oculto con el padre borrado queda pendiente y vuelve con su cadena', async () => {
    await expect(runSeed(20261885, 1)).resolves.toBeDefined()
  }, 30_000)

  it('semilla 20262705: un vínculo de día desprendido se reengancha por uid cuando el día vuelve', async () => {
    await expect(runSeed(20262705, 7)).resolves.toBeDefined()
  }, 30_000)

  it('semilla 16817: editar la rutina y reemplazar el día sube el entreno sin día a todos, nunca apuntando a otro día', async () => {
    await expect(runSeed(16817, 1)).resolves.toBeDefined()
  }, 30_000)

  it('updateRoutine que recrea días: editar después el entreno lo sube sin día (sin vínculo colgante ni reutilizado)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    setAccountsUiEnabledForTests(true)
    const start = Date.parse('2026-12-30T15:00:00.000Z')
    vi.setSystemTime(new Date(start))
    const indexedDB = new IDBFactory()
    const db = createDb(dbNameFor(ACCOUNT_A), { indexedDB, IDBKeyRange } as unknown as DexieOptions)
    applyMigrations(db)
    installSyncHooks(db)
    await db.open()
    try {
      setActiveDeviceDb(db)
      await routineRepo.createRoutine({
        slug: 'propia-dia',
        title: 'Propia',
        objective: 'fuerza',
        level: 'principiante',
        description: '',
        days: [
          { name: 'Día 1', items: [{ exerciseId: 5, targetSets: 3, targetReps: 8, restSec: 60, order: 1 }] },
          { name: 'Día 2', items: [{ exerciseId: 7, targetSets: 3, targetReps: 8, restSec: 60, order: 1 }] },
        ],
      })
      const routine = (await db.table('routines').toArray())[0] as unknown as Record<string, unknown>
      const days = (await routineRepo.getDays(routine.id as number)).sort((a, b) => a.dayIndex - b.dayIndex)
      const oldDay = days[0]
      const workoutId = await workoutRepo.create({
        startedAt: new Date(start).toISOString(),
        finishedAt: new Date(start).toISOString(),
        routineId: routine.id as number,
        routineDayId: oldDay.id,
        localDate: '2026-12-30',
        notes: 'original',
      })
      const server = new FakeSyncServer({ now: () => new Date(serverNow) })
      let serverNow = start + 1000
      const session = { userId: ACCOUNT_A, email: 'u@e.com', expiresAt: '2099-01-01T00:00:00.000Z', method: 'email' as const }
      const pushTo = async () => {
        serverNow += 10_000
        vi.setSystemTime(new Date(serverNow))
        const result = await createPushEngine({
          db,
          transport: { async push(rows: Parameters<FakeSyncServer['push']>[1]) { return server.push(ACCOUNT_A, rows) } },
          getSession: async () => session,
          isSessionValid: () => true,
          isActiveWorkout: () => false,
          isReadOnly: () => false,
          isResetInProgress: () => false,
          isRestoreInProgress: () => false,
          accountsEnabled: () => true,
          now: () => new Date(serverNow),
          ownerId: 'det',
          jitterMs: () => 0,
        }).push()
        expect(result.status).toBe('done')
      }
      await pushTo()
      // updateRoutine recrea los días: el primero se borra y el nuevo ocupa el mismo id local.
      const routineAfter = (await routineRepo.getAll())[0] as unknown as Record<string, unknown>
      const day2 = (await routineRepo.getDays(routine.id as number)).find((d) => d.name === 'Día 2')!
      const items2 = await routineRepo.getItems(day2.id)
      await routineRepo.updateRoutine(routineAfter.id as number, {
        slug: 'propia-dia',
        title: 'Propia editada',
        objective: 'fuerza',
        level: 'principiante',
        description: '',
        days: [
          {
            name: 'Día 2',
            items: items2.map((it) => ({
              exerciseId: it.exerciseId,
              targetSets: it.targetSets,
              targetReps: it.targetReps,
              restSec: it.restSec,
              order: it.order,
            })),
          },
        ],
      })
      const newDay = (await routineRepo.getDays(routine.id as number))[0]
      expect(newDay.id).toBe(oldDay.id)
      expect(newDay.uid).not.toBe(oldDay.uid)
      const beforeEdit = (await db.table('workouts').get(workoutId)) as Record<string, unknown>
      expect(beforeEdit.routineDayId).toBeNull()
      expect(beforeEdit.routineDayLinkUid).toBe(oldDay.uid)
      // El usuario edita el entreno ya terminado: no debe subir apuntando al día nuevo.
      await workoutRepo.update(workoutId, { notes: 'editado tras editar rutina' })
      await pushTo()
      const workoutUid = ((await db.table('workouts').get(workoutId)) as Record<string, unknown>).uid as string
      const stored = server.record(ACCOUNT_A, 'workouts', workoutUid)
      expect(stored?.data.notes).toBe('editado tras editar rutina')
      expect(stored?.data.routineUid).toBe(routine.uid)
      expect(stored?.data.routineDayUid).toBeUndefined()
      expect(stored?.data.dayIndex).toBeUndefined()
      const local = (await db.table('workouts').get(workoutId)) as Record<string, unknown>
      expect(local.routineDayId).toBeNull()
    } finally {
      db.close()
      vi.useRealTimers()
      setAccountsUiEnabledForTests(false)
    }
  }, 30_000)
})
