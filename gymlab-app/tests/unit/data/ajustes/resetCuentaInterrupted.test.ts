// Propósito: Reglas de interrupción y concurrencia — el marcador se escribe antes del primer borrado y se limpia al final; un corte se completa en el arranque siguiente antes de abrir bases; una base bloqueada se vacía o informa el fallo; un fallo del marcador aborta sin borrar.
// Cubre: F148.8 T1 (marcador, recuperación de wipe interrumpido, base bloqueada) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetCuentaInterrupted.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const memory = new Map<string, string>()
const sessionMemory = new Map<string, string>()
const fullStorage = (values: Map<string, string>) => ({
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => void values.set(key, value),
  removeItem: (key: string) => void values.delete(key),
  clear: () => values.clear(),
  key: (index: number) => [...values.keys()][index] ?? null,
  get length() {
    return values.size
  },
})

vi.stubGlobal('localStorage', fullStorage(memory))
vi.stubGlobal('sessionStorage', fullStorage(sessionMemory))

vi.mock('@/data/liveStepsBridge', () => ({
  clearLiveStepsData: vi.fn(async () => ({
    available: false,
    enabled: false,
    permission: false,
    sensor: false,
    running: false,
    error: null,
  })),
}))
vi.mock('@/data/liveHeartRateBridge', () => ({
  clearLiveHeartRatePairing: vi.fn(async () => undefined),
}))
vi.mock('@/data/localNotificationsBackend', () => ({
  getLocalNotificationsBackend: vi.fn(async () => ({ cancel: vi.fn(async () => undefined) })),
}))

const { runFactoryReset } = await import('@/data/maintenance/reset')
const {
  markResetInProgress,
  clearResetInProgress,
  readResetInProgress,
} = await import('@/data/maintenance/resetStorage')
const { wipeGymLabDatabases } = await import('@/data/maintenance/wipeDatabases')
const { completeInterruptedReset } = await import('@/data/maintenance/resetRecovery')
const { dbNameFor, backupDbNameFor } = await import('@/domain/accountDb')

const ID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const DB_A = dbNameFor(ID_A)
const BACKUP_A = backupDbNameFor(ID_A)
const OWN_DBS = ['GymLabDB', 'GymLabBackup', DB_A, BACKUP_A]
const FOREIGN = 'OtraAppDB'

const makeDb = async (name: string) => {
  const database = new Dexie(name)
  database.version(1).stores({ meta: 'key' })
  await database.open()
  await database.table('meta').put({ key: 'k', value: name })
  return database
}

beforeEach(async () => {
  memory.clear()
  sessionMemory.clear()
  for (const name of [...OWN_DBS, FOREIGN]) await Dexie.delete(name).catch(() => undefined)
})

afterEach(async () => {
  vi.restoreAllMocks()
  for (const name of [...OWN_DBS, FOREIGN]) await Dexie.delete(name).catch(() => undefined)
})

describe('marcador de wipe interrumpido', () => {
  it('se escribe antes del primer borrado y se limpia último, antes del reload', async () => {
    const snapshots: boolean[] = []
    const record = () => snapshots.push(readResetInProgress())
    const result = await runFactoryReset({
      readSession: async () => ({ sessionActive: true, activeAccountId: ID_A }),
      ensureUploaded: async () => 'confirmed',
      hasOtherUnsyncedData: async () => false,
      beginWipe: markResetInProgress,
      signOutSession: async () => { record() },
      cancelNotifications: async () => { record() },
      transaction: async (scope) => {
        record()
        await scope()
      },
      getTables: () => [],
      deleteBackups: async () => { record() },
      wipeDatabases: async () => { record() },
      resetStores: () => record(),
      clearStorage: () => record(),
      endWipe: clearResetInProgress,
      reload: () => {
        record()
        expect(memory.has('gymlab.resetInProgress')).toBe(false)
      },
    })

    expect(result).toEqual({ status: 'done' })
    expect(snapshots).toEqual([true, true, true, true, true, true, true, false])
    expect(readResetInProgress()).toBe(false)
  })

  it('si el marcador no se puede escribir, aborta antes de borrar y de cerrar sesión', async () => {
    const events: string[] = []
    const deps = {
      readSession: async () => ({ sessionActive: true, activeAccountId: ID_A }),
      ensureUploaded: async () => 'confirmed' as const,
      hasOtherUnsyncedData: async () => false,
      beginWipe: () => {
        throw new Error('storage bloqueado')
      },
      signOutSession: async () => {
        events.push('sign-out')
      },
      cancelNotifications: async () => {
        events.push('notifications')
      },
      transaction: async (scope: () => Promise<void>) => {
        events.push('transaction')
        await scope()
      },
      getTables: () => [],
      deleteBackups: async () => { events.push('delete-backups') },
      wipeDatabases: async () => { events.push('wipe-databases') },
      resetStores: () => events.push('stores'),
      clearStorage: () => events.push('storage'),
      endWipe: () => events.push('end-wipe'),
      reload: () => events.push('reload'),
    }
    await expect(runFactoryReset(deps)).rejects.toThrow('storage bloqueado')
    expect(events).toEqual([])
  })

  it('completeInterruptedReset borra todas las bases propias, limpia claves y marcador, y conserva ajenas y sobrevivientes', async () => {
    for (const name of OWN_DBS) {
      const database = await makeDb(name)
      database.close()
    }
    const foreign = await makeDb(FOREIGN)
    foreign.close()

    memory.set('gymlab.resetInProgress', '1')
    memory.set('gymlab.activeAccountId', ID_A)
    memory.set(`gymlab.sessionValidated.${ID_A}`, '2026-12-27T10:00:00.000Z')
    memory.set(`gymlab.deviceMetaCarried.${ID_A}`, '1')
    memory.set('gymlab-goals', '{"state":{}}')
    memory.set('sb-ejemplo-auth-token', '{"user":{"id":"' + ID_A + '"}}')
    memory.set('gymlab.sessionClockHighest', '2026-12-27T10:00:00.000Z')
    memory.set('gymlab.debug', '1')
    memory.set('gymlab.dev.accountsUi', '1')
    sessionMemory.set('gymLab-preloadReload', '1')

    await completeInterruptedReset()

    for (const name of OWN_DBS) expect(await Dexie.exists(name), name).toBe(false)
    expect(await Dexie.exists(FOREIGN)).toBe(true)
    expect(memory.has('gymlab.resetInProgress')).toBe(false)
    expect(memory.has('gymlab.activeAccountId')).toBe(false)
    expect(memory.has(`gymlab.sessionValidated.${ID_A}`)).toBe(false)
    expect(memory.has(`gymlab.deviceMetaCarried.${ID_A}`)).toBe(false)
    expect(memory.has('gymlab-goals')).toBe(false)
    expect(memory.has('sb-ejemplo-auth-token')).toBe(false)
    expect(sessionMemory.has("gymLab-preloadReload")).toBe(false)
    expect(memory.get('gymlab.sessionClockHighest')).toBe('2026-12-27T10:00:00.000Z')
    expect(memory.get('gymlab.debug')).toBe('1')
    expect(memory.get('gymlab.dev.accountsUi')).toBe('1')
  })

  it('con el marcador presente, el arranque resuelve la cuenta activa como anónima', async () => {
    memory.set('gymlab.activeAccountId', ID_A)
    memory.set('gymlab.resetInProgress', '1')
    vi.resetModules()
    const active = await import('@/data/activeAccount')
    expect(active.bootAccountId()).toBeNull()
    vi.resetModules()
  })

  it('readResetInProgress tolera storage bloqueado sin romper el arranque', () => {
    expect(readResetInProgress()).toBe(false)
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqueado')
      },
    })
    expect(readResetInProgress()).toBe(false)
    vi.stubGlobal('localStorage', fullStorage(memory))
  })
})

describe('base bloqueada por otra pestaña', () => {
  it('vacía sus tablas aunque deleteDatabase quede bloqueado y no cuelga', async () => {
    const database = await makeDb(DB_A)
    memory.set('gymlab.activeAccountId', ID_A)
    const started = Date.now()
    await wipeGymLabDatabases({
      activeDbName: 'GymLabDB',
      includeActive: false,
      deleteTimeoutMs: 120,
    })
    expect(Date.now() - started).toBeLessThan(2000)
    expect(await database.table('meta').count()).toBe(0)
    database.close()
    // La petición de borrado pendiente se resuelve al cerrar la conexión de la otra pestaña.
    await Dexie.delete(DB_A).catch(() => undefined)
  })

  it('informa el fallo si no puede vaciar una base de cuenta y no la da por borrada', async () => {
    // Abierta por otra pestaña: tampoco se puede borrar el archivo, así que quedan datos.
    const database = await makeDb(DB_A)
    database.on('versionchange', () => false)
    const clearSpy = vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementation(() => {
      throw new Error('sin espacio')
    })
    await expect(
      wipeGymLabDatabases({
        activeDbName: 'GymLabDB',
        includeActive: false,
        deleteTimeoutMs: 120,
      }),
    ).rejects.toThrow('sin espacio')
    clearSpy.mockRestore()
    database.close()
    await Dexie.delete(DB_A).catch(() => undefined)
  })
})
