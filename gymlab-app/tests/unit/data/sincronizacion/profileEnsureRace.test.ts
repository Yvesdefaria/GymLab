// Propósito: garantizar que el arranque no pisa un perfil ya creado entre su lectura y su creación (carrera de dos arranques o semilla concurrente); el perfil existente conserva todos sus campos.
// Cubre: F150 U7 / F161 arranque · Ejecutar: npx vitest run tests/unit/data/sincronizacion/profileEnsureRace.test.ts
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { ensureProfileRow } from '@/data/repositories/dexie/profileRepo'

const opened: GymLabDB[] = []

afterEach(async () => {
  for (const database of opened.splice(0)) {
    database.close()
    await database.delete()
  }
})

describe('ensureProfileRow ante una carrera de arranque', () => {
  it('no pisa un perfil creado entre la lectura y la creación', async () => {
    const database = createDb('profile-ensure-race')
    applyMigrations(database)
    installSyncHooks(database)
    await database.open()
    opened.push(database)
    const real = database.profile
    const seeded = {
      id: 1,
      uid: '0190a000-0000-7000-8000-00000000beef',
      displayName: 'Yves',
      weeklyGoal: 5,
      createdAt: '2024-01-01T00:00:00.000Z',
      userId: '0190a000-0000-7000-8000-00000000cafe',
      updatedAt: '2024-01-01T00:00:00.000Z',
    }
    let raced = false
    const racingProfile = {
      get: async (key: number) => {
        const value = await real.get(key)
        if (!raced && key === 1) {
          raced = true
          await real.put(seeded as never)
        }
        return value
      },
      add: real.add.bind(real),
      put: real.put.bind(real),
      update: real.update.bind(real),
    }
    const fakeDb = {
      profile: racingProfile,
      transaction: async (
        _mode: string,
        _table: unknown,
        fn: (tx: unknown) => Promise<unknown>,
      ) => fn({}),
    }
    const result = await ensureProfileRow(fakeDb as unknown as GymLabDB)
    expect(raced).toBe(true)
    const stored = await real.get(1)
    expect(stored).toMatchObject({
      displayName: 'Yves',
      weeklyGoal: 5,
      createdAt: seeded.createdAt,
      updatedAt: seeded.updatedAt,
      userId: seeded.userId,
      uid: seeded.uid,
    })
    expect(result).toMatchObject({ displayName: 'Yves', weeklyGoal: 5 })
  })
})
