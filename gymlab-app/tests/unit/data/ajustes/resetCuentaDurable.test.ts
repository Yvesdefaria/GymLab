// Propósito: un reset cortado por el cierre de la app se completa aunque el sistema pierda lo último escrito en localStorage; al terminar no queda sesión guardada ni base auxiliar.
// Cubre: F148.8 T1c (L8, D1 y D2) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetCuentaDurable.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const memory = new Map<string, string>()
const sessionMemory = new Map<string, string>()
const storageOf = (values: Map<string, string>) => ({
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => void values.set(key, value),
  removeItem: (key: string) => void values.delete(key),
  key: (index: number) => [...values.keys()][index] ?? null,
  get length() {
    return values.size
  },
})
vi.stubGlobal('localStorage', storageOf(memory))
vi.stubGlobal('sessionStorage', storageOf(sessionMemory))
vi.mock('@/data/liveStepsBridge', () => ({ clearLiveStepsData: vi.fn(async () => undefined) }))
vi.mock('@/data/liveHeartRateBridge', () => ({ clearLiveHeartRatePairing: vi.fn(async () => undefined) }))
vi.mock('@/data/localNotificationsBackend', () => ({
  getLocalNotificationsBackend: vi.fn(async () => ({ cancel: vi.fn(async () => undefined) })),
}))

const secure = vi.hoisted(() => ({ native: false, values: new Map<string, string>(), hang: false }))
vi.mock('@/platform', async (original) => ({ ...(await original<object>()), isNative: () => secure.native }))
vi.mock('@/platform/secureStorage', () => ({
  secureSessionStorage: () => ({
    keys: () => (secure.hang ? new Promise(() => undefined) : Promise.resolve([...secure.values.keys()])),
    getItem: async (key: string) => secure.values.get(key) ?? null,
    removeItem: async (key: string) => void secure.values.delete(key),
    setItem: async () => undefined,
  }),
}))

const { runFactoryReset, defaultDeps } = await import('@/data/maintenance/reset')
const { completeInterruptedReset } = await import('@/data/maintenance/resetRecovery')
const { settleReset, readResetJournal } = await import('@/data/maintenance/resetJournal')
const { hasPendingReset } = await import('@/data/maintenance/resetStorage')
const { db } = await import('@/data/repositories/dexie/db')
const { dbNameFor } = await import('@/domain/accountDb')

const ID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const DB_A = dbNameFor(ID_A)
const JOURNAL = 'GymLabReset'
const names = async () => (await indexedDB.databases()).map((info) => info.name)

const write = async (name: string, value: string) => {
  const database = new Dexie(name)
  database.version(1).stores({ meta: 'key' })
  await database.open()
  await database.table('meta').put({ key: 'k', value })
  database.close()
}

const seed = async () => {
  await db.open()
  await db.table('meta').put({ key: 'viejo', value: '1' })
  await write(DB_A, 'viejo')
  memory.set('gymlab-goals', 'viejo')
  memory.set(`gymlab.sessionValidated.${ID_A}`, 'viejo')
  memory.set('gymlab.debug', '1')
}
// La app muere: localStorage vuelve a lo último que llegó a disco y sessionStorage se pierde.
const kill = (disk: Map<string, string>) => {
  db.close()
  memory.clear()
  for (const [key, value] of disk) memory.set(key, value)
  sessionMemory.clear()
}
// El sello interno no es un dato del usuario.
const visible = () => {
  const { 'gymlab.resetSeal': seal, ...rest } = Object.fromEntries(memory)
  expect(seal).toBeTruthy()
  return rest
}
const reset = (over: object = {}) =>
  runFactoryReset(
    { ...defaultDeps, resetStores: () => undefined, reload: () => undefined, ...over },
    { confirmOtherAccounts: true },
  )

beforeEach(async () => {
  memory.clear()
  sessionMemory.clear()
  secure.native = false
  secure.hang = false
  secure.values.clear()
  db.close()
  for (const name of ['GymLabDB', 'GymLabBackup', DB_A, JOURNAL]) await Dexie.delete(name)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('cierre de la app durante el reset', () => {
  it('a mitad del borrado: sin rastro en localStorage, el arranque lo completa y recarga', async () => {
    await seed()
    const disk = new Map(memory)
    void reset({ wipeDatabases: () => new Promise(() => undefined) })
    await vi.waitFor(async () => expect((await readResetJournal())?.phase).toBe('wiping'))
    await vi.waitFor(async () => expect(await db.table('meta').count()).toBe(0))
    kill(disk)

    expect(await completeInterruptedReset()).toEqual({ reload: true })
    expect(await names()).toEqual([JOURNAL])
    expect(visible()).toEqual({ 'gymlab.debug': '1' })
    expect(await completeInterruptedReset()).toEqual({ reload: false })
  })

  it('justo al terminar: las claves viejas que vuelven se borran, las bases nuevas no', async () => {
    await seed()
    const disk = new Map(memory)
    await reset()
    kill(disk)
    await write('GymLabDB', 'nuevo')

    expect(await completeInterruptedReset()).toEqual({ reload: true })
    expect(visible()).toEqual({ 'gymlab.debug': '1' })
    expect(await names()).toContain('GymLabDB')
  })

  it('en un arranque normal tras el reset no toca nada y al asentarse no deja la base auxiliar', async () => {
    await seed()
    await reset()
    memory.set('gymlab-goals', 'nuevo')
    expect(await completeInterruptedReset()).toEqual({ reload: false })
    expect(memory.get('gymlab-goals')).toBe('nuevo')
    await settleReset()
    expect(await names()).not.toContain(JOURNAL)

    sessionMemory.clear()
    expect(await completeInterruptedReset()).toEqual({ reload: false })
    expect(memory.get('gymlab-goals')).toBe('nuevo')
  })

  it('si la marca nunca se retira, los arranques siguientes no borran claves ni sesión nuevas', async () => {
    await seed()
    await reset()
    memory.set('gymlab-goals', 'nuevo')
    memory.set('sb-p-auth-token', 'nueva')
    // Otra pestaña u otro arranque: sin sessionStorage y con la marca aún en settling.
    for (let boot = 0; boot < 3; boot += 1) {
      sessionMemory.clear()
      expect((await readResetJournal())?.phase).toBe('settling')
      expect(await completeInterruptedReset()).toEqual({ reload: false })
    }
    expect(memory.get('gymlab-goals')).toBe('nuevo')
    expect(memory.get('sb-p-auth-token')).toBe('nueva')
  })

  it('un segundo reset no pierde su marca por el cierre del primero', async () => {
    await seed()
    await reset()
    const settling = settleReset()
    await defaultDeps.beginWipe?.()
    await settling
    expect((await readResetJournal())?.phase).toBe('wiping')
  })

  it('lo que quedó pendiente también sobrevive a la pérdida de localStorage', async () => {
    await seed()
    const open = indexedDB.open.bind(indexedDB)
    const remove = indexedDB.deleteDatabase.bind(indexedDB)
    const damaged = (name: string) => {
      if (name === DB_A) throw new Error('dañada')
    }
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(indexedDB, 'open').mockImplementation((name: string, version?: number) => {
      damaged(name)
      return version === undefined ? open(name) : open(name, version)
    })
    vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation((name: string) => {
      damaged(name)
      return remove(name)
    })
    memory.set('gymlab.resetInProgress', '1')
    await completeInterruptedReset()
    await settleReset()
    memory.delete('gymlab.resetInProgress')
    expect(await completeInterruptedReset()).toEqual({ reload: false })
    expect(memory.get('gymlab.resetInProgress')).toBe(JSON.stringify([DB_A]))
    expect(hasPendingReset()).toBe(true)

    vi.restoreAllMocks()
    await completeInterruptedReset()
    await settleReset()
    expect(await names()).not.toContain(DB_A)
    expect(await names()).not.toContain(JOURNAL)
    expect(hasPendingReset()).toBe(false)
  })

  it('si la marca durable no se puede escribir, no se borra nada', async () => {
    await seed()
    const open = indexedDB.open.bind(indexedDB)
    vi.spyOn(indexedDB, 'open').mockImplementation((name: string, version?: number) => {
      if (name === JOURNAL) throw new Error('disco lleno')
      return version === undefined ? open(name) : open(name, version)
    })
    await expect(reset()).rejects.toThrow('disco lleno')
    expect(await db.table('meta').count()).toBe(1)
    expect(memory.get('gymlab-goals')).toBe('viejo')
    expect(memory.has('gymlab.resetInProgress')).toBe(false)
  })

  it('si no se pudo vaciar la base activa, no queda ninguna marca', async () => {
    await seed()
    await expect(reset({ transaction: async () => { throw new Error('llena') } })).rejects.toThrow('llena')
    expect(memory.has('gymlab.resetInProgress')).toBe(false)
    expect(await names()).not.toContain(JOURNAL)
  })

  it('sin reset en curso no crea ni abre bases', async () => {
    const open = vi.spyOn(indexedDB, 'open')
    expect(await completeInterruptedReset()).toEqual({ reload: false })
    expect(open).not.toHaveBeenCalled()
    expect(await names()).toEqual([])
  })
})

describe('sesión en el almacenamiento seguro', () => {
  it('un reset terminado la quita aunque localStorage no tenga marcas de cuenta', async () => {
    secure.native = true
    secure.values.set('sb-p-auth-token', '{}')
    secure.values.set('otra', 'x')
    await db.open()
    expect(await reset()).toEqual({ status: 'done' })
    expect([...secure.values.keys()]).toEqual(['otra'])
  })

  it('si el almacenamiento seguro no responde, el arranque sigue y lo deja pendiente', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    secure.native = true
    secure.hang = true
    memory.set('gymlab.resetInProgress', '1')
    await completeInterruptedReset()
    expect(memory.get('gymlab.resetInProgress')).toBe('["@session"]')
    expect(hasPendingReset()).toBe(true)
  }, 10_000)
})
