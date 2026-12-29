// Propósito: un borrado que no puede completarse nunca se lleva datos creados después: solo se reintenta lo que faltó, por nombre, y jamás la base que la app está por usar.
// Cubre: F148.8 T1b (L6) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetCuentaPendiente.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const memory = new Map<string, string>()
const storageOf = (values: Map<string, string>) => ({
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => void values.set(key, value),
  removeItem: (key: string) => void values.delete(key),
  clear: () => values.clear(),
  key: (index: number) => [...values.keys()][index] ?? null,
  get length() {
    return values.size
  },
})
vi.stubGlobal('localStorage', storageOf(memory))
vi.stubGlobal('sessionStorage', storageOf(new Map()))
vi.mock('@/data/liveStepsBridge', () => ({ clearLiveStepsData: vi.fn(async () => undefined) }))
vi.mock('@/data/liveHeartRateBridge', () => ({ clearLiveHeartRatePairing: vi.fn(async () => undefined) }))

const secure = vi.hoisted(() => ({
  native: false,
  keys: vi.fn(async (): Promise<string[]> => []),
  removeItem: vi.fn(async () => undefined),
}))
vi.mock('@/platform', async (original) => ({
  ...(await original<object>()),
  isNative: () => secure.native,
}))
vi.mock('@/platform/secureStorage', () => ({ secureSessionStorage: () => secure }))

const { completeInterruptedReset } = await import('@/data/maintenance/resetRecovery')
const { pendingResetNames } = await import('@/data/maintenance/resetStorage')
const { runFactoryReset } = await import('@/data/maintenance/reset')
const { dbNameFor, backupDbNameFor } = await import('@/domain/accountDb')

const MARKER = 'gymlab.resetInProgress'
const ID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const DB_A = dbNameFor(ID_A)
const BACKUP_A = backupDbNameFor(ID_A)
const ALL = ['GymLabDB', 'GymLabBackup', DB_A, BACKUP_A]

const write = async (name: string, value: string) => {
  const database = new Dexie(name)
  database.version(1).stores({ meta: 'key' })
  await database.open()
  await database.table('meta').put({ key: 'k', value })
  database.close()
}
const read = async (name: string): Promise<unknown> => {
  const database = new Dexie(name)
  database.version(1).stores({ meta: 'key' })
  await database.open()
  const row = await database.table('meta').get('k')
  database.close()
  return row?.value
}

// Base dañada: no abre ni se deja borrar.
const damage = (...names: string[]) => {
  const open = indexedDB.open.bind(indexedDB)
  const remove = indexedDB.deleteDatabase.bind(indexedDB)
  const guard = (name: string) => {
    if (names.includes(name)) throw new Error(`dañada ${name}`)
  }
  vi.spyOn(indexedDB, 'open').mockImplementation((name: string, version?: number) => {
    guard(name)
    return version === undefined ? open(name) : open(name, version)
  })
  vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation((name: string) => {
    guard(name)
    return remove(name)
  })
}

beforeEach(async () => {
  memory.clear()
  secure.native = false
  secure.keys.mockReset().mockResolvedValue([])
  secure.removeItem.mockReset().mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  for (const name of [...ALL, 'GymLabReset']) await Dexie.delete(name)
})
afterEach(async () => {
  vi.restoreAllMocks()
  for (const name of [...ALL, 'GymLabReset']) await Dexie.delete(name)
})

describe('borrado incompleto', () => {
  it('con una cuenta dañada borra el resto y los arranques siguientes conservan lo nuevo', async () => {
    for (const name of ALL) await write(name, 'viejo')
    memory.set(MARKER, '1')
    memory.set('gymlab.activeAccountId', ID_A)
    damage(DB_A)

    await completeInterruptedReset()
    expect(await Dexie.exists('GymLabDB')).toBe(false)
    expect(await Dexie.exists('GymLabBackup')).toBe(false)
    expect(await Dexie.exists(BACKUP_A)).toBe(false)
    expect(pendingResetNames()).toEqual([DB_A])

    await write('GymLabDB', 'nuevo')
    memory.set('gymlab.theme', 'elegido-despues')
    memory.set('sb-ejemplo-auth-token', '{}')
    for (let boot = 0; boot < 3; boot += 1) await completeInterruptedReset()
    expect(await read('GymLabDB')).toBe('nuevo')
    expect(memory.get('gymlab.theme')).toBe('elegido-despues')
    expect(memory.has('sb-ejemplo-auth-token')).toBe(true)
    expect(pendingResetNames()).toEqual([DB_A])

    vi.restoreAllMocks()
    await completeInterruptedReset()
    expect(await Dexie.exists(DB_A)).toBe(false)
    expect(memory.has(MARKER)).toBe(false)
    expect(await read('GymLabDB')).toBe('nuevo')
  })

  it('si la dañada es la que la app va a usar, no queda pendiente', async () => {
    await write('GymLabDB', 'viejo')
    memory.set(MARKER, '1')
    damage('GymLabDB')
    await completeInterruptedReset()
    expect(memory.has(MARKER)).toBe(false)

    vi.restoreAllMocks()
    await write('GymLabDB', 'nuevo')
    await completeInterruptedReset()
    expect(await read('GymLabDB')).toBe('nuevo')
  })

  it('una cuenta pendiente a la que se volvió a entrar deja de estarlo si sigue sin poder borrarse', async () => {
    await write(DB_A, 'viejo')
    memory.set(MARKER, JSON.stringify([DB_A]))
    memory.set('gymlab.activeAccountId', ID_A)
    damage(DB_A)
    await completeInterruptedReset()
    expect(memory.has(MARKER)).toBe(false)
    expect(memory.get('gymlab.activeAccountId')).toBe(ID_A)
  })

  it('otra pestaña que impide borrar no deja nada pendiente: las tablas ya están vacías', async () => {
    const holder = new Dexie(DB_A, { autoOpen: false })
    holder.version(1).stores({ meta: 'key' })
    await holder.open()
    holder.on('versionchange', () => false)
    await holder.table('meta').put({ key: 'k', value: 'viejo' })
    memory.set(MARKER, '1')
    await completeInterruptedReset()
    expect(memory.has(MARKER)).toBe(false)
    expect(await holder.table('meta').count()).toBe(0)
    holder.close()
  })

  it('una apertura que responde tarde no vacía nada', async () => {
    await write(DB_A, 'viejo')
    memory.set(MARKER, JSON.stringify([DB_A]))
    const open = indexedDB.open.bind(indexedDB)
    let late: (() => void) | undefined
    vi.spyOn(indexedDB, 'open').mockImplementation((name: string) => {
      const real = open(name)
      const fake = { result: undefined as unknown, onsuccess: null as null | (() => void) }
      real.onsuccess = () => {
        fake.result = real.result
        late = () => fake.onsuccess?.()
      }
      return fake as unknown as IDBOpenDBRequest
    })
    vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation(() => {
      throw new Error('no se puede')
    })
    await completeInterruptedReset()
    expect(pendingResetNames()).toEqual([DB_A])
    late?.()
    await new Promise((resolve) => setTimeout(resolve, 30))
    vi.restoreAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await read(DB_A)).toBe('viejo')
  }, 15_000)

  it('una sesión nativa que no se pudo quitar se reintenta, pero no cierra una nueva', async () => {
    secure.native = true
    secure.keys.mockResolvedValue(['sb-x-auth-token', 'otra'])
    secure.removeItem.mockRejectedValue(new Error('keystore'))
    memory.set(MARKER, '1')
    await completeInterruptedReset()
    expect(memory.has(MARKER)).toBe(true)
    expect(pendingResetNames()).toEqual([])

    memory.set('gymlab.activeAccountId', ID_A)
    secure.removeItem.mockReset().mockResolvedValue(undefined)
    await completeInterruptedReset()
    expect(secure.removeItem).not.toHaveBeenCalled()
    expect(memory.has(MARKER)).toBe(false)
  })

  it('con pendientes por nombre, el arranque respeta la cuenta activa', async () => {
    memory.set('gymlab.activeAccountId', ID_A)
    memory.set(MARKER, JSON.stringify([BACKUP_A]))
    vi.resetModules()
    const active = await import('@/data/activeAccount')
    expect(active.bootAccountId()).toBe(ID_A)
    vi.resetModules()
  })
})

describe('fallos durante el reset', () => {
  const deps = (over: object = {}) => {
    const calls: string[] = []
    const step = (name: string) => () => void calls.push(name)
    return {
      calls,
      value: {
        readSession: async () => ({ sessionActive: true, activeAccountId: ID_A }),
        ensureUploaded: async () => 'confirmed' as const,
        hasOtherUnsyncedData: async () => false,
        beginWipe: step('begin'),
        signOutSession: async () => step('sign-out')(),
        cancelNotifications: async () => undefined,
        transaction: async (scope: () => Promise<void>) => scope(),
        getTables: () => [],
        deleteBackups: async () => undefined,
        wipeDatabases: async () => undefined,
        resetStores: step('stores'),
        clearStorage: step('storage'),
        endWipe: step('end'),
        reload: step('reload'),
        ...over,
      },
    }
  }

  it('si no se pudo vaciar la base activa no hay nada que completar: quita la marca e informa', async () => {
    const { calls, value } = deps({ transaction: async () => { throw new Error('llena') } })
    await expect(runFactoryReset(value)).rejects.toThrow('llena')
    expect(calls).toEqual(['begin', 'sign-out', 'end'])
  })

  it('si falla otra base ya con la activa vacía, recarga y el arranque completa el resto', async () => {
    const { calls, value } = deps({ wipeDatabases: async () => { throw new Error('dañada') } })
    await expect(runFactoryReset(value)).resolves.toEqual({ status: 'done' })
    expect(calls).toEqual(['begin', 'sign-out', 'stores', 'reload'])
  })
})
