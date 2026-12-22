// Propósito: El interruptor de la UI de cuentas está apagado en producción, solo los tests lo encienden en memoria y el override local exige el guard DEV (se elimina en el build).
// Cubre: F148.7 S1–S3, F148.4 T2 · Ejecutar: npx vitest run tests/unit/domain/cuenta/featureFlags.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  ACCOUNTS_UI_ENABLED,
  accountsUiEnabled,
  setAccountsUiEnabledForTests,
} from '@/contracts/featureFlags'
import { STORAGE_KEYS } from '@/contracts/storage'
import { isUserDataMetaKey } from '@/domain/metaKeys'

afterEach(() => {
  setAccountsUiEnabledForTests(false)
  vi.unstubAllGlobals()
})

describe('interruptor de la UI de cuentas', () => {
  it('arranca apagado y el test lo puede encender solo en memoria', () => {
    expect(ACCOUNTS_UI_ENABLED).toBe(false)
    expect(accountsUiEnabled()).toBe(false)
    setAccountsUiEnabledForTests(true)
    expect(accountsUiEnabled()).toBe(true)
    setAccountsUiEnabledForTests(false)
    expect(accountsUiEnabled()).toBe(false)
  })

  it('la fuente declara el interruptor en falso y el override local está guardado por import.meta.env.DEV', () => {
    const source = readFileSync(
      path.join(process.cwd(), 'src/contracts/featureFlags.ts'),
      'utf8',
    )
    expect(source).toMatch(/export const ACCOUNTS_UI_ENABLED = false\b/)
    expect(source).not.toMatch(/import\.meta\.env\.(VITE_|)[A-Z0-9_]*ACCOUNT/i)
    // Vite reemplaza import.meta.env.DEV por false en producción: sin este guard la
    // clave local podría encender el interruptor en el build publicado.
    expect(source).toMatch(/if \(!import\.meta\.env\.DEV\) return false/)
    expect(source).toMatch(/localStorage\.getItem\(STORAGE_KEYS\.devAccountsUi\) === '1'/)
  })

  it('el override local solo enciende el interruptor con la clave en 1 (en tests DEV es true)', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    })
    expect(accountsUiEnabled()).toBe(false)
    values.set(STORAGE_KEYS.devAccountsUi, '1')
    expect(accountsUiEnabled()).toBe(true)
    values.set(STORAGE_KEYS.devAccountsUi, '0')
    expect(accountsUiEnabled()).toBe(false)
  })

  it('distingue las claves de meta que son datos del usuario de las del dispositivo', () => {
    expect(isUserDataMetaKey('profileName')).toBe(true)
    expect(isUserDataMetaKey('onboardingAnswers')).toBe(true)
    expect(isUserDataMetaKey('avatarUri')).toBe(true)
    expect(isUserDataMetaKey('settings')).toBe(false)
    expect(isUserDataMetaKey('theme')).toBe(false)
    expect(isUserDataMetaKey('tourDone')).toBe(false)
  })
})
