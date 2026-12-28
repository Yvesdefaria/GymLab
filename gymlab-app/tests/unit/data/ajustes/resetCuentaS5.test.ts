// Propósito: S5 — sin cuentas en el dispositivo el reset conserva el mismo flujo, las mismas claves borradas y el mismo orden, sin cargar Supabase ni abrir bases extra.
// Cubre: F148.8 T1 (S5, sin cuentas en el dispositivo) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetCuentaS5.test.ts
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

const flags = vi.hoisted(() => ({
  authRepo: false,
  supabase: false,
  securePlugin: false,
}))

vi.mock('@/data/repositories/authRepo', () => {
  flags.authRepo = true
  return { authRepo: {} }
})
vi.mock('@supabase/supabase-js', () => {
  flags.supabase = true
  return { createClient: () => ({}) }
})
vi.mock('@aparajita/capacitor-secure-storage', () => {
  flags.securePlugin = true
  return { SecureStorage: {} }
})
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

const { runFactoryReset, defaultDeps } = await import('@/data/maintenance/reset')
const { readResetSession } = await import('@/data/accountReset')
const { hasOtherAccountUnsyncedData } = await import('@/data/accountDbInspection')
const { wipeGymLabDatabases } = await import('@/data/maintenance/wipeDatabases')

beforeEach(async () => {
  memory.clear()
  sessionMemory.clear()
  flags.authRepo = false
  flags.supabase = false
  flags.securePlugin = false
  await Dexie.delete('GymLabDB')
  await Dexie.delete('GymLabBackup')
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Dexie.delete('GymLabDB')
  await Dexie.delete('GymLabBackup')
})

describe('S5 · sin cuentas en el dispositivo', () => {
  it('no hay sesión, no hay otra cuenta sin subir y no se carga auth, Supabase ni almacenamiento seguro', async () => {
    const session = await readResetSession()
    expect(session).toEqual({ sessionActive: false, activeAccountId: null })
    expect(await hasOtherAccountUnsyncedData(null)).toBe(false)
    expect(flags.authRepo).toBe(false)
    expect(flags.supabase).toBe(false)
    expect(flags.securePlugin).toBe(false)
  })

  it('el reset sin sesión no llama al puerto de subida ni cierra sesión, y mantiene el orden histórico', async () => {
    const events: string[] = []
    const result = await runFactoryReset({
      readSession: async () => ({ sessionActive: false, activeAccountId: null }),
      ensureUploaded: async () => {
        events.push('upload')
        return 'confirmed'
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
      resetStores: () => events.push('stores'),
      clearStorage: () => events.push('storage'),
      reload: () => events.push('reload'),
    })

    expect(result).toEqual({ status: 'done' })
    expect(events).toEqual([
      'notifications',
      'transaction',
      'delete-backups',
      'stores',
      'storage',
      'reload',
    ])
  })

  it('borrar bases sin cuentas no abre ninguna base: solo borra GymLabBackup', async () => {
    const backup = new Dexie('GymLabBackup')
    backup.version(1).stores({ snapshots: '++id' })
    await backup.open()
    backup.close()

    const openSpy = vi.spyOn(indexedDB, 'open')
    await wipeGymLabDatabases({ activeDbName: 'GymLabDB', includeActive: false })
    expect(openSpy).not.toHaveBeenCalled()
    expect(await Dexie.exists('GymLabBackup')).toBe(false)
  })

  it('las dependencias por defecto no cargan auth al construir el reset', () => {
    expect(defaultDeps.readSession).toBeDefined()
    expect(defaultDeps.ensureUploaded).toBeDefined()
    expect(flags.authRepo).toBe(false)
  })
})
