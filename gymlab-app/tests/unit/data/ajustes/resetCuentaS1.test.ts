// Propósito: S1 — el reset con cuenta borra todas las bases locales de GymLab (anónima, de la cuenta activa, de otras cuentas y sus copias), cierra la sesión y las claves de cuenta, conservando solo las claves de dispositivo permitidas.
// Cubre: F148.8 T1 (S1, orden y claves) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetCuentaS1.test.ts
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

const { runFactoryReset, createFactoryResetDefaultDeps, defaultDeps } = await import(
  '@/data/maintenance/reset'
)
const { markResetInProgress, clearResetInProgress, clearResetStorage } = await import(
  '@/data/maintenance/resetStorage'
)
const { wipeGymLabDatabases } = await import('@/data/maintenance/wipeDatabases')
const { clearSupabaseSession } = await import('@/data/accountReset')
const { dbNameFor, backupDbNameFor } = await import('@/domain/accountDb')
const { dexieMaintenance } = await import('@/data/repositories/dexie/maintenanceDexie')

const ID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ID_B = '11111111-2222-4333-8444-555555555555'
const OWN_DBS = [
  'GymLabDB',
  'GymLabBackup',
  dbNameFor(ID_A),
  backupDbNameFor(ID_A),
  dbNameFor(ID_B),
  backupDbNameFor(ID_B),
]
const FOREIGN_DB = 'OtraAppDB'

const makeDb = async (name: string, row: Record<string, unknown>) => {
  const database = new Dexie(name)
  database.version(1).stores({ meta: 'key' })
  await database.open()
  await database.table('meta').put(row)
  database.close()
}

beforeEach(async () => {
  memory.clear()
  sessionMemory.clear()
  for (const name of [...OWN_DBS, FOREIGN_DB]) await Dexie.delete(name).catch(() => undefined)
})

afterEach(async () => {
  for (const name of [...OWN_DBS, FOREIGN_DB]) await Dexie.delete(name).catch(() => undefined)
  vi.restoreAllMocks()
})

describe('S1 · reset con cuenta activa y subida confirmada', () => {
  it('ejecuta comprobar → subir → marcar → cerrar sesión → borrar → limpiar claves → recargar', async () => {
    const events: string[] = []
    const deps = {
      readSession: async () => {
        events.push('read-session')
        return { sessionActive: true, activeAccountId: ID_A }
      },
      ensureUploaded: async () => {
        events.push('upload')
        return 'confirmed' as const
      },
      hasOtherUnsyncedData: async () => {
        events.push('other-accounts')
        return false
      },
      beginWipe: () => events.push('begin-wipe'),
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
      deleteBackups: async () => {
        events.push('delete-backups')
      },
      wipeDatabases: async () => {
        events.push('wipe-databases')
      },
      resetStores: () => events.push('stores'),
      clearStorage: () => events.push('storage'),
      endWipe: () => events.push('end-wipe'),
      reload: () => events.push('reload'),
    }

    const result = await runFactoryReset(deps)

    expect(result).toEqual({ status: 'done' })
    expect(events).toEqual([
      'read-session',
      'upload',
      'other-accounts',
      'begin-wipe',
      'sign-out',
      'notifications',
      'transaction',
      'delete-backups',
      'wipe-databases',
      'stores',
      'storage',
      'end-wipe',
      'reload',
    ])
  })

  it('borra todas las bases GymLab propias y copias, limpia sesión y claves de cuenta, y no toca bases ajenas', async () => {
    for (const name of OWN_DBS) await makeDb(name, { key: 'dato', value: name })
    await makeDb(FOREIGN_DB, { key: 'ajena', value: 'se-queda' })

    memory.set('gymlab.activeAccountId', ID_A)
    memory.set(`gymlab.deviceMetaCarried.${ID_A}`, '1')
    memory.set(`gymlab.sessionValidated.${ID_A}`, '2026-12-27T10:00:00.000Z')
    memory.set('gymlab-goals', JSON.stringify({ state: { goals: { 1: 10 } }, version: 0 }))
    memory.set('gymlab.sessionClockHighest', '2026-12-27T10:00:00.000Z')
    memory.set('gymlab.debug', '1')
    memory.set('gymlab.dev.accountsUi', '1')
    memory.set('otra-clave-ajena', 'sobrevive')
    memory.set('sb-ejemplo-auth-token', JSON.stringify({ user: { id: ID_A } }))
    memory.set('sb-ejemplo-auth-token-user', JSON.stringify({ id: ID_A }))
    memory.set('sb-ejemplo-auth-token-code-verifier', 'verificador')
    sessionMemory.set('gymLab-preloadReload', '1')

    const result = await runFactoryReset({
      readSession: async () => ({ sessionActive: true, activeAccountId: ID_A }),
      ensureUploaded: async () => 'confirmed',
      hasOtherUnsyncedData: async () => false,
      beginWipe: markResetInProgress,
      signOutSession: async () => {
        await clearSupabaseSession()
      },
      cancelNotifications: async () => undefined,
      transaction: async (scope) => {
        await scope()
      },
      getTables: () => [],
      deleteBackups: async () => undefined,
      wipeDatabases: () =>
        wipeGymLabDatabases({ activeDbName: dbNameFor(ID_A), includeActive: true }),
      resetStores: () => undefined,
      clearStorage: clearResetStorage,
      endWipe: clearResetInProgress,
      reload: () => undefined,
    })

    expect(result).toEqual({ status: 'done' })
    for (const name of OWN_DBS) {
      expect(await Dexie.exists(name), `${name} debe borrarse`).toBe(false)
    }
    expect(await Dexie.exists(FOREIGN_DB)).toBe(true)

    expect(memory.has('gymlab.activeAccountId')).toBe(false)
    expect(memory.has(`gymlab.deviceMetaCarried.${ID_A}`)).toBe(false)
    expect(memory.has(`gymlab.sessionValidated.${ID_A}`)).toBe(false)
    expect(memory.has('gymlab-goals')).toBe(false)
    expect(memory.has('sb-ejemplo-auth-token')).toBe(false)
    expect(memory.has('sb-ejemplo-auth-token-user')).toBe(false)
    expect(memory.has('sb-ejemplo-auth-token-code-verifier')).toBe(false)
    expect(sessionMemory.has('gymLab-preloadReload')).toBe(false)
    expect(memory.has('gymlab.resetInProgress')).toBe(false)

    expect(memory.get('gymlab.sessionClockHighest')).toBe('2026-12-27T10:00:00.000Z')
    expect(memory.get('gymlab.debug')).toBe('1')
    expect(memory.get('gymlab.dev.accountsUi')).toBe('1')
    expect(memory.get('otra-clave-ajena')).toBe('sobrevive')
  })

  it('las dependencias por defecto incluyen el cierre de sesión y el borrado de todas las bases', () => {
    const deps = createFactoryResetDefaultDeps(dexieMaintenance)
    expect(typeof deps.readSession).toBe('function')
    expect(typeof deps.ensureUploaded).toBe('function')
    expect(typeof deps.signOutSession).toBe('function')
    expect(typeof deps.hasOtherUnsyncedData).toBe('function')
    expect(typeof deps.beginWipe).toBe('function')
    expect(typeof deps.endWipe).toBe('function')
    expect(typeof deps.wipeDatabases).toBe('function')
  })

  it('el cierre de sesión sin red borra igual la sesión local y no bloquea el reset', async () => {
    vi.resetModules()
    memory.set('sb-ejemplo-auth-token', JSON.stringify({ user: { id: ID_A } }))
    memory.set('sb-ejemplo-auth-token-user', '{}')
    const signOut = vi.fn(async () => {
      const error = Object.assign(new Error('Sin conexión'), { code: 'network' })
      throw error
    })
    vi.doMock('@/data/repositories/authRepo', () => ({ authRepo: { signOut } }))
    try {
      const accountReset = await import('@/data/accountReset')
      await expect(accountReset.signOutAndClearSession()).resolves.toBeUndefined()
      expect(signOut).toHaveBeenCalledTimes(1)
      expect(memory.has('sb-ejemplo-auth-token')).toBe(false)
      expect(memory.has('sb-ejemplo-auth-token-user')).toBe(false)
    } finally {
      vi.doUnmock('@/data/repositories/authRepo')
      vi.resetModules()
    }
    // defaultDeps sigue siendo utilizable tras el reset de módulos en este archivo.
    expect(defaultDeps).toBeDefined()
  })
})
