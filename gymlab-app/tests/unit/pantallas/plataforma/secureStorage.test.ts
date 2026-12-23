// @vitest-environment jsdom
// Propósito: El adaptador SecureStorage de platform/ usa el plugin de almacenamiento seguro solo en nativo, delega set/get/remove y ante un fallo lanza un error tipado sin caer a localStorage.
// Cubre: F148.4 T3 (S5, S7) · Ejecutar: npx vitest run tests/unit/pantallas/plataforma/secureStorage.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => {
  const state = { native: true }
  const values = new Map<string, string>()
  const getItem = vi.fn(async (key: string) => values.get(key) ?? null)
  const setItem = vi.fn(async (key: string, value: string) => {
    values.set(key, value)
  })
  const removeItem = vi.fn(async (key: string) => {
    values.delete(key)
  })
  const pluginLoaded = { value: false }
  return { state, values, getItem, setItem, removeItem, pluginLoaded }
})

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => hoisted.state.native,
    getPlatform: () => (hoisted.state.native ? 'android' : 'web'),
  },
}))

vi.mock('@aparajita/capacitor-secure-storage', () => {
  hoisted.pluginLoaded.value = true
  return {
    SecureStorage: {
      getItem: hoisted.getItem,
      setItem: hoisted.setItem,
      removeItem: hoisted.removeItem,
    },
  }
})

const load = async () => {
  vi.resetModules()
  return import('@/platform/secureStorage')
}

beforeEach(() => {
  hoisted.state.native = true
  hoisted.values.clear()
  hoisted.getItem.mockClear()
  hoisted.setItem.mockClear()
  hoisted.removeItem.mockClear()
  hoisted.pluginLoaded.value = false
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('SecureStorage de platform/ (F148.4 T3)', () => {
  it('en web no ofrece almacenamiento seguro ni importa el plugin (el SDK usa su default)', async () => {
    hoisted.state.native = false
    const lsGet = vi.spyOn(Storage.prototype, 'getItem')
    const lsSet = vi.spyOn(Storage.prototype, 'setItem')
    const { secureSessionStorage } = await load()

    expect(secureSessionStorage()).toBeNull()
    expect(hoisted.pluginLoaded.value).toBe(false)
    expect(lsGet).not.toHaveBeenCalled()
    expect(lsSet).not.toHaveBeenCalled()
  })

  it('en nativo delega setItem, getItem y removeItem en el plugin (sin localStorage)', async () => {
    const lsGet = vi.spyOn(Storage.prototype, 'getItem')
    const lsSet = vi.spyOn(Storage.prototype, 'setItem')
    const lsRemove = vi.spyOn(Storage.prototype, 'removeItem')
    const { secureSessionStorage } = await load()
    const storage = secureSessionStorage()
    expect(storage).not.toBeNull()
    // El plugin recién se importa en el primer uso, no al pedir el adaptador.
    expect(hoisted.pluginLoaded.value).toBe(false)

    await storage!.setItem('sb-proyecto-auth-token', '{"refresh_token":"r"}')
    await expect(storage!.getItem('sb-proyecto-auth-token')).resolves.toBe(
      '{"refresh_token":"r"}',
    )
    await expect(storage!.getItem('no-existe')).resolves.toBeNull()
    await storage!.removeItem('sb-proyecto-auth-token')
    await expect(storage!.getItem('sb-proyecto-auth-token')).resolves.toBeNull()

    expect(hoisted.setItem).toHaveBeenCalledWith('sb-proyecto-auth-token', '{"refresh_token":"r"}')
    expect(hoisted.getItem).toHaveBeenCalledWith('sb-proyecto-auth-token')
    expect(hoisted.removeItem).toHaveBeenCalledWith('sb-proyecto-auth-token')
    expect(lsGet).not.toHaveBeenCalled()
    expect(lsSet).not.toHaveBeenCalled()
    expect(lsRemove).not.toHaveBeenCalled()
  })

  it('si el plugin falla, los tres métodos rechazan con SecureStorageError y nunca caen a localStorage', async () => {
    const lsGet = vi.spyOn(Storage.prototype, 'getItem')
    const lsSet = vi.spyOn(Storage.prototype, 'setItem')
    const lsRemove = vi.spyOn(Storage.prototype, 'removeItem')
    const { secureSessionStorage, SecureStorageError } = await load()
    const storage = secureSessionStorage()!

    hoisted.getItem.mockRejectedValueOnce(new Error('keystore caído'))
    hoisted.setItem.mockRejectedValueOnce(new Error('keystore caído'))
    hoisted.removeItem.mockRejectedValueOnce(new Error('keystore caído'))

    const expected = expect.objectContaining({
      name: 'SecureStorageError',
      code: 'secure-storage',
    })
    await expect(storage.getItem('k')).rejects.toEqual(expected)
    await expect(storage.setItem('k', 'v')).rejects.toEqual(expected)
    await expect(storage.removeItem('k')).rejects.toEqual(expected)
    expect(new SecureStorageError()).toBeInstanceOf(Error)

    expect(lsGet).not.toHaveBeenCalled()
    expect(lsSet).not.toHaveBeenCalled()
    expect(lsRemove).not.toHaveBeenCalled()
  })
})
