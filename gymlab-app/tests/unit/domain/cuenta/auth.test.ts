// Propósito: Validación del correo antes de pedir el enlace, selección del redirect nativo (esquema propio), extracción del code PKCE del callback, normalización del código de 6 dígitos y detección de error del callback.
// Cubre: F148.4 T3/T5 (S8, S10, L11) · Ejecutar: npx vitest run tests/unit/domain/cuenta/auth.test.ts
// F148.4: validación del correo antes de pedir el enlace de inicio de sesión.
import { describe, expect, it } from 'vitest'
import {
  authRedirectTo,
  extractAuthCallbackCode,
  isAuthCallbackError,
  isValidEmail,
  isValidEmailCode,
  NATIVE_AUTH_CALLBACK_URL,
  normalizeEmail,
  normalizeEmailCode,
} from '@/domain/auth'

describe('correo para el enlace de inicio de sesión', () => {
  it.each(['yo@ejemplo.com', 'a.b+gym@sub.dominio.es', ' Yo@Ejemplo.com '])('%s es válido', (e) => {
    expect(isValidEmail(e)).toBe(true)
  })
  it.each(['', 'yo', 'yo@', '@ejemplo.com', 'yo@ejemplo', 'yo ejemplo@x.com', 'yo@@x.com'])('%s no es válido', (e) => {
    expect(isValidEmail(e)).toBe(false)
  })
  it('normaliza espacios y mayúsculas', () => {
    expect(normalizeEmail(' Yo@Ejemplo.COM ')).toBe('yo@ejemplo.com')
  })
})

describe('redirect del enlace de inicio de sesión (F148.4 T3 · S8)', () => {
  it('en nativo usa el esquema propio y en web la raíz del origen', () => {
    expect(authRedirectTo(true, 'https://app.gymlab.dev')).toBe('com.gymlab.app://auth-callback')
    expect(authRedirectTo(false, 'https://app.gymlab.dev')).toBe('https://app.gymlab.dev/')
    expect(NATIVE_AUTH_CALLBACK_URL).toBe('com.gymlab.app://auth-callback')
  })

  it('extrae el code PKCE solo del callback propio', () => {
    expect(extractAuthCallbackCode('com.gymlab.app://auth-callback?code=abc123')).toBe('abc123')
    expect(extractAuthCallbackCode('com.gymlab.app://auth-callback/?code=abc123')).toBe('abc123')
    expect(extractAuthCallbackCode('com.gymlab.app:///auth-callback?code=abc123')).toBe('abc123')
  })

  it.each([
    null,
    undefined,
    '',
    'no-es-una-url',
    'com.gymlab.app://pasos',
    'com.gymlab.app://pasos?code=abc123',
    'com.gymlab.app://auth-callback',
    'com.gymlab.app://auth-callback?error=access_denied',
    'https://app.gymlab.dev/auth/callback?code=abc123',
    'otro://auth-callback?code=abc123',
    'https://com.gymlab.app/auth-callback?code=abc123',
  ])('ignora %s', (url) => {
    expect(extractAuthCallbackCode(url)).toBeNull()
  })

  it.each([
    ['COM.GYMLAB.APP://AUTH-CALLBACK?code=k', 'k'],
    ['com.gymlab.app://auth-callback.evil?code=k', null],
    ['com.gymlab.app://evil/auth-callback?code=k', null],
  ])('exige el host exacto: %s', (url, expected) => {
    expect(extractAuthCallbackCode(url)).toBe(expected)
  })
})

describe('código de 6 dígitos del correo (F148.4 T5 · S10)', () => {
  it('normaliza espacios y separadores y recorta a 6 dígitos', () => {
    expect(normalizeEmailCode(' 123 456 ')).toBe('123456')
    expect(normalizeEmailCode('123-456')).toBe('123456')
    expect(normalizeEmailCode('1234567')).toBe('123456')
    expect(normalizeEmailCode('abc')).toBe('')
  })

  it('solo acepta exactamente 6 dígitos', () => {
    expect(isValidEmailCode('123456')).toBe(true)
    for (const bad of ['', '12345', '1234567', '12345a', ' 123456 ']) {
      expect(isValidEmailCode(bad), bad).toBe(false)
    }
  })
})

describe('error del callback propio (F148.4 T5 · L11)', () => {
  it('detecta el error solo en el callback propio', () => {
    expect(
      isAuthCallbackError('com.gymlab.app://auth-callback?error=access_denied&error_code=otp_expired'),
    ).toBe(true)
    expect(isAuthCallbackError('com.gymlab.app://auth-callback?code=x')).toBe(false)
    expect(isAuthCallbackError('com.gymlab.app://pasos?error=x')).toBe(false)
    expect(isAuthCallbackError('https://evil/auth-callback?error=x')).toBe(false)
    expect(isAuthCallbackError('no-es-url')).toBe(false)
  })
})
