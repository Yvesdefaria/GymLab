// @vitest-environment jsdom
// Propósito: La marca de última validación online vive por cuenta en el dispositivo (fuera de Dexie), la validez usa el reloj monótono (bordes 23/30 días, cambio de zona horaria, reloj atrasado) y se borra solo al cerrar esa cuenta.
// Cubre: F149.2 T2 (S6) · Ejecutar: npx vitest run tests/unit/data/cuenta/sessionRevalidation.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/contracts/storage'
import {
  AUTO_REVALIDATION_THROTTLE_MS,
  clearSessionValidated,
  currentSessionValidity,
  isAutoRevalidationDue,
  readLastValidatedAt,
  recordSessionValidated,
  sessionValidatedStorageKey,
} from '@/data/sessionRevalidation'

const DOM_WINDOW = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window
const ACCOUNT_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACCOUNT_B = '11111111-2222-4333-8444-555555555555'
const DAY = 86_400_000
const T0 = new Date('2027-01-01T10:00:00.000Z')
const plus = (days: number) => new Date(T0.getTime() + days * DAY)

beforeEach(() => {
  vi.stubGlobal('localStorage', DOM_WINDOW.localStorage)
  DOM_WINDOW.localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('marca de validación por cuenta en el dispositivo', () => {
  it('la clave del dispositivo está en contracts/storage y es por cuenta', () => {
    expect(STORAGE_KEYS.sessionValidatedPrefix).toBe('gymlab.sessionValidated.')
    expect(sessionValidatedStorageKey(ACCOUNT_A)).toBe(`gymlab.sessionValidated.${ACCOUNT_A}`)

    recordSessionValidated(ACCOUNT_A, T0)

    expect(localStorage.getItem(`gymlab.sessionValidated.${ACCOUNT_A}`)).toBe(T0.toISOString())
    expect(readLastValidatedAt(ACCOUNT_A)).toBe(T0.toISOString())
    expect(readLastValidatedAt(ACCOUNT_B)).toBeNull()
  })

  it('un valor corrupto o un storage bloqueado cuentan como sin validación', () => {
    localStorage.setItem(sessionValidatedStorageKey(ACCOUNT_A), 'no-es-fecha')
    expect(readLastValidatedAt(ACCOUNT_A)).toBeNull()

    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    })
    expect(readLastValidatedAt(ACCOUNT_A)).toBeNull()
    expect(recordSessionValidated(ACCOUNT_A, T0)).toBe(T0.toISOString())
    expect(() => clearSessionValidated(ACCOUNT_A)).not.toThrow()
  })

  it('cerrar sesión borra solo la marca de esa cuenta', () => {
    recordSessionValidated(ACCOUNT_A, T0)
    recordSessionValidated(ACCOUNT_B, T0)

    clearSessionValidated(ACCOUNT_A)

    expect(readLastValidatedAt(ACCOUNT_A)).toBeNull()
    expect(readLastValidatedAt(ACCOUNT_B)).toBe(T0.toISOString())
  })
})

describe('throttle de la revalidación automática', () => {
  it('es de 12 h: no toca antes y sí a partir de las 12 h; sin marca o corrupta siempre toca', () => {
    expect(AUTO_REVALIDATION_THROTTLE_MS).toBe(12 * 60 * 60 * 1000)
    const last: string = T0.toISOString()
    const hours = (h: number) => new Date(T0.getTime() + h * 3_600_000)
    expect(isAutoRevalidationDue(last, hours(11))).toBe(false)
    expect(isAutoRevalidationDue(last, hours(12))).toBe(true)
    expect(isAutoRevalidationDue(last, hours(24))).toBe(true)
    expect(isAutoRevalidationDue(null, T0)).toBe(true)
    expect(isAutoRevalidationDue('no-es-fecha', T0)).toBe(true)
  })
})

describe('validez con el reloj monótono del dispositivo', () => {
  it('bordes de 23 y 30 días: aviso a los 7 días y vencida a los 30', () => {
    recordSessionValidated(ACCOUNT_A, T0)

    expect(currentSessionValidity(ACCOUNT_A, plus(22))).toMatchObject({ state: 'valid', daysLeft: 8 })
    expect(currentSessionValidity(ACCOUNT_A, plus(23))).toMatchObject({
      state: 'warning',
      daysLeft: 7,
    })
    expect(currentSessionValidity(ACCOUNT_A, new Date(plus(30).getTime() - 1))).toMatchObject({
      state: 'warning',
      daysLeft: 1,
    })
    expect(currentSessionValidity(ACCOUNT_A, plus(30))).toMatchObject({
      state: 'expired',
      daysLeft: 0,
    })
  })

  it('un cambio de zona horaria no altera la validez (mismos instantes)', () => {
    localStorage.setItem(sessionValidatedStorageKey(ACCOUNT_A), '2027-01-01T11:00:00+01:00')
    expect(readLastValidatedAt(ACCOUNT_A)).toBe('2027-01-01T10:00:00.000Z')

    const utc = currentSessionValidity(ACCOUNT_A, new Date('2027-01-24T10:00:00.000Z'))
    // El mismo instante escrito con otro offset (12:00+02:00) da exactamente lo mismo.
    const shifted = currentSessionValidity(ACCOUNT_A, new Date('2027-01-24T12:00:00+02:00'))

    expect(shifted).toEqual(utc)
    expect(utc).toMatchObject({
      state: 'warning',
      daysLeft: 7,
      expiresAt: '2027-01-31T10:00:00.000Z',
    })
  })

  it('con el reloj atrasado una sesión vencida no revive y la marca no retrocede', () => {
    recordSessionValidated(ACCOUNT_A, T0)
    const expiredAt = plus(31)
    expect(currentSessionValidity(ACCOUNT_A, expiredAt)).toMatchObject({ state: 'expired' })

    const clockBack = plus(1)
    expect(currentSessionValidity(ACCOUNT_A, clockBack)).toMatchObject({
      state: 'expired',
      daysLeft: 0,
    })

    // Validar con el reloj atrasado no escribe una marca anterior a la hora más alta vista.
    const recorded = recordSessionValidated(ACCOUNT_A, clockBack)
    expect(recorded).toBe(expiredAt.toISOString())
    expect(readLastValidatedAt(ACCOUNT_A)).toBe(expiredAt.toISOString())
  })
})
