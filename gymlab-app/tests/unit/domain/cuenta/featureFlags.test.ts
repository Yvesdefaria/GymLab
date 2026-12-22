// Propósito: El interruptor de la UI de cuentas está apagado en producción y solo los tests pueden encenderlo en memoria (sin variables de entorno).
// Cubre: F148.7 S1–S3 · Ejecutar: npx vitest run tests/unit/domain/cuenta/featureFlags.test.ts
import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  ACCOUNTS_UI_ENABLED,
  accountsUiEnabled,
  setAccountsUiEnabledForTests,
} from '@/contracts/featureFlags'
import { isUserDataMetaKey } from '@/domain/metaKeys'

afterEach(() => setAccountsUiEnabledForTests(false))

describe('interruptor de la UI de cuentas', () => {
  it('arranca apagado y el test lo puede encender solo en memoria', () => {
    expect(ACCOUNTS_UI_ENABLED).toBe(false)
    expect(accountsUiEnabled()).toBe(false)
    setAccountsUiEnabledForTests(true)
    expect(accountsUiEnabled()).toBe(true)
    setAccountsUiEnabledForTests(false)
    expect(accountsUiEnabled()).toBe(false)
  })

  it('la fuente declara el interruptor en falso y no lee variables de entorno', () => {
    const source = readFileSync(
      path.join(process.cwd(), 'src/contracts/featureFlags.ts'),
      'utf8',
    )
    expect(source).toMatch(/export const ACCOUNTS_UI_ENABLED = false\b/)
    expect(source).not.toMatch(/import\.meta\.env\.(VITE_|)[A-Z0-9_]*ACCOUNT/i)
    expect(source).not.toMatch(/localStorage|sessionStorage/)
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
