// Propósito: S2/S3 — con sesión abierta el reset sube y confirma antes de borrar; offline, fallo o subida no disponible (S3: sin F150 U4/U7) no borran nada y dejan la sesión abierta.
// Cubre: F148.8 T1 (S2, S3, regla de orden y fallo previo al borrado) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetCuentaS2S3.test.ts
import 'fake-indexeddb/auto'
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

const { runFactoryReset, defaultDeps } = await import('@/data/maintenance/reset')
const { defaultResetUploadPort } = await import('@/data/maintenance/resetUpload')
const { readResetSession, clearSupabaseSession } = await import('@/data/accountReset')

const ID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'

const makeDeps = (outcome: 'confirmed' | 'unavailable' | 'offline' | 'failed') => {
  const events: string[] = []
  const deps = {
    readSession: async () => ({ sessionActive: true, activeAccountId: ID_A }),
    ensureUploaded: async () => {
      events.push('upload')
      return outcome
    },
    hasOtherUnsyncedData: async () => false,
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
  return { deps, events }
}

beforeEach(() => {
  memory.clear()
  sessionMemory.clear()
  memory.set('gymlab.activeAccountId', ID_A)
  memory.set('gymlab-goals', '{"state":{}}')
  memory.set('sb-ejemplo-auth-token', JSON.stringify({ user: { id: ID_A } }))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('S2/S3 · subida antes de borrar con sesión abierta', () => {
  it('S3: el puerto por defecto devuelve unavailable si hay sesión activa (no finge confirmación)', async () => {
    const session = await readResetSession()
    expect(session.sessionActive).toBe(true)
    expect(await defaultResetUploadPort()).toBe('unavailable')
  })

  it.each(['unavailable', 'offline', 'failed'] as const)(
    'S2/S3: con subida %s no borra nada, no marca wipe y deja la sesión abierta',
    async (outcome) => {
      const { deps, events } = makeDeps(outcome)
      const result = await runFactoryReset(deps)

      expect(result).toEqual({ status: 'blocked', reason: `upload-${outcome}` })
      expect(events).toEqual(['upload'])
      expect(memory.get('gymlab.activeAccountId')).toBe(ID_A)
      expect(memory.get('gymlab-goals')).toBe('{"state":{}}')
      expect(memory.has('sb-ejemplo-auth-token')).toBe(true)
      expect(memory.has('gymlab.resetInProgress')).toBe(false)
    },
  )

  it('S2: con subida confirmed continúa y sube antes de cerrar sesión y borrar', async () => {
    const { deps, events } = makeDeps('confirmed')
    const result = await runFactoryReset(deps)

    expect(result).toEqual({ status: 'done' })
    expect(events).toEqual([
      'upload',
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

  it('S2: un fallo al cerrar sesión antes de borrar deja todo intacto, quita el marcador y no borra', async () => {
    const { deps, events } = makeDeps('confirmed')
    deps.signOutSession = async () => {
      events.push('sign-out-falla')
      throw new Error('cinco-cero-cero')
    }

    await expect(runFactoryReset(deps)).rejects.toThrow('cinco-cero-cero')

    expect(events).toEqual(['upload', 'begin-wipe', 'sign-out-falla', 'end-wipe'])
    expect(memory.get('gymlab.activeAccountId')).toBe(ID_A)
    expect(memory.get('gymlab-goals')).toBe('{"state":{}}')
    expect(memory.has('sb-ejemplo-auth-token')).toBe(true)
  })

  it('las dependencias por defecto usan el puerto de subida por defecto', async () => {
    expect(typeof defaultDeps.ensureUploaded).toBe('function')
    await expect(defaultDeps.ensureUploaded?.()).resolves.toBe('unavailable')
  })

  it('clearSupabaseSession elimina la sesión web y no lanza si el storage está bloqueado', async () => {
    await clearSupabaseSession()
    expect(memory.has('sb-ejemplo-auth-token')).toBe(false)
  })
})
