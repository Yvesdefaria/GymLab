// F148.4 T3 (S5, S7): almacenamiento seguro nativo (Android Keystore vía
// @aparajita/capacitor-secure-storage) para la sesión de Supabase. En web no se usa:
// el SDK conserva su almacenamiento por defecto. Un fallo del almacenamiento seguro
// nunca cae a localStorage/IndexedDB en claro: se convierte en SecureStorageError.
import { isNative } from './index'

export interface SecureStorage {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
  // F148.8: listado de claves para borrar la sesión de Supabase sin SecretStorage.clear().
  keys: () => Promise<string[]>
}

// Error tipado del almacenamiento seguro: nunca incluye claves ni valores.
export class SecureStorageError extends Error {
  readonly code = 'secure-storage' as const

  constructor() {
    super('Almacenamiento seguro no disponible')
    this.name = 'SecureStorageError'
  }
}

const guard = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run()
  } catch (error) {
    if (error instanceof SecureStorageError) throw error
    throw new SecureStorageError()
  }
}

// Se importa el plugin recién en el primer uso y nunca se devuelve el Proxy de
// Capacitor desde una función async (el runtime le pediría `.then`).
export const createSecureStorage = (): SecureStorage => ({
  getItem: (key) =>
    guard(async () => {
      const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
      return (await SecureStorage.getItem(key)) ?? null
    }),
  setItem: (key, value) =>
    guard(async () => {
      const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
      await SecureStorage.setItem(key, value)
    }),
  removeItem: (key) =>
    guard(async () => {
      const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
      await SecureStorage.removeItem(key)
    }),
  keys: () =>
    guard(async () => {
      const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
      return SecureStorage.keys()
    }),
})

// null = en web el SDK de Supabase usa su almacenamiento por defecto.
export const secureSessionStorage = (): SecureStorage | null =>
  isNative() ? createSecureStorage() : null
