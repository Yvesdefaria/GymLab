// @vitest-environment jsdom
// Propósito: En nativo la sesión de Supabase vive en el almacenamiento seguro: el reset la limpia por claves y cerrar sesión sin red no bloquea ni deja claves locales; sin marcas de cuenta no se toca el plugin seguro.
// Cubre: F148.8 T1 (reglas de sesión web/Keystore y S5 en nativo) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetCuentaNative.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => {
  const secureValues = new Map<string, string>()
  const native = { value: true }
  const keys = vi.fn(async () => [...secureValues.keys()])
  const getItem = vi.fn(async (key: string) => secureValues.get(key) ?? null)
  const removeItem = vi.fn(async (key: string) => void secureValues.delete(key))
  const setItem = vi.fn(async (key: string, value: string) => void secureValues.set(key, value))
  const signOut = vi.fn(async () => {
    const error = Object.assign(new Error('Sin conexión'), { code: 'network' })
    throw error
  })
  return {
    secureValues,
    native,
    keys,
    getItem,
    removeItem,
    setItem,
    signOut,
    secureStorage: { getItem, setItem, removeItem, keys },
  }
})

vi.mock('@/platform', () => ({
  isNative: () => hoisted.native.value,
}))
vi.mock('@/platform/secureStorage', () => ({
  secureSessionStorage: () => hoisted.secureStorage,
  SecureStorageError: class extends Error {},
}))
vi.mock('@/data/repositories/authRepo', () => ({
  authRepo: { signOut: hoisted.signOut },
}))

const localValues = new Map<string, string>()
const localMemory = {
  getItem: (key: string) => localValues.get(key) ?? null,
  setItem: (key: string, value: string) => void localValues.set(key, value),
  removeItem: (key: string) => void localValues.delete(key),
  clear: () => localValues.clear(),
  key: (index: number) => [...localValues.keys()][index] ?? null,
  get length() {
    return localValues.size
  },
}
vi.stubGlobal('localStorage', localMemory)
vi.stubGlobal('window', { localStorage: localMemory })

const { clearSupabaseSession, readResetSession, signOutAndClearSession } = await import(
  '@/data/accountReset'
)

const ID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'

beforeEach(() => {
  localValues.clear()
  hoisted.secureValues.clear()
  hoisted.native.value = true
  hoisted.keys.mockClear()
  hoisted.getItem.mockClear()
  hoisted.removeItem.mockClear()
  hoisted.signOut.mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('reset con sesión en almacenamiento seguro nativo', () => {
  it('borra solo las claves de Supabase del almacenamiento seguro y conserva otras claves', async () => {
    hoisted.secureValues.set('sb-proyecto-auth-token', '{"user":{"id":"' + ID_A + '"}}')
    hoisted.secureValues.set('sb-proyecto-auth-token-user', '{}')
    hoisted.secureValues.set('sb-proyecto-auth-token-code-verifier', 'v')
    hoisted.secureValues.set('otro-secreto', 'queda')

    await clearSupabaseSession()

    expect(hoisted.secureValues.has('sb-proyecto-auth-token')).toBe(false)
    expect(hoisted.secureValues.has('sb-proyecto-auth-token-user')).toBe(false)
    expect(hoisted.secureValues.has('sb-proyecto-auth-token-code-verifier')).toBe(false)
    expect(hoisted.secureValues.get('otro-secreto')).toBe('queda')
  })

  it('sin marcas de cuenta no lee el almacenamiento seguro (S5 en nativo)', async () => {
    hoisted.secureValues.set('sb-proyecto-auth-token', '{"user":{"id":"' + ID_A + '"}}')
    const session = await readResetSession()
    expect(session).toEqual({ sessionActive: false, activeAccountId: null })
    expect(hoisted.keys).not.toHaveBeenCalled()
  })

  it('con marcas de cuenta y sesión segura detecta la sesión activa', async () => {
    localMemory.setItem(`gymlab.sessionValidated.${ID_A}`, '2026-12-27T10:00:00.000Z')
    hoisted.secureValues.set('sb-proyecto-auth-token', '{"user":{"id":"' + ID_A + '"}}')
    const session = await readResetSession()
    expect(session).toEqual({ sessionActive: true, activeAccountId: ID_A })
  })

  it('cerrar sesión sin red limpia igual la sesión local y el almacenamiento seguro', async () => {
    localMemory.setItem('gymlab.activeAccountId', ID_A)
    localMemory.setItem('sb-proyecto-auth-token', '{"user":{"id":"' + ID_A + '"}}')
    hoisted.secureValues.set('sb-proyecto-auth-token', '{"user":{"id":"' + ID_A + '"}}')

    await expect(signOutAndClearSession()).resolves.toBeUndefined()

    expect(hoisted.signOut).toHaveBeenCalledTimes(1)
    expect(localMemory.getItem('gymlab.activeAccountId')).toBeNull()
    expect(localMemory.getItem('sb-proyecto-auth-token')).toBeNull()
    expect(hoisted.secureValues.has('sb-proyecto-auth-token')).toBe(false)
  })
})
