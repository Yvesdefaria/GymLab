// @vitest-environment jsdom
// Propósito: Reloj monótono y marcas por cuenta: con el reloj atrasado una sesión vencida sigue vencida y la marca no retrocede; un salto de +365 días la vence hasta la próxima validación online; los ids de cuenta no distinguen mayúsculas y cada cuenta tiene su propia marca.
// Cubre: F149.2 T2 (S6) · Ejecutar: npx vitest run tests/unit/data/cuenta/sessionClockJump.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearSessionValidated,
  currentSessionValidity,
  readLastValidatedAt,
  recordSessionValidated,
  sessionValidatedStorageKey,
} from '@/data/sessionRevalidation'

const DOM_WINDOW = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window
const ACCOUNT_LOWER = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACCOUNT_UPPER = ACCOUNT_LOWER.toUpperCase()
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

describe('reloj monótono de la sesión', () => {
  it('con el reloj atrasado la sesión vencida sigue vencida y la marca no retrocede', () => {
    recordSessionValidated(ACCOUNT_LOWER, T0)
    const expiredNow = plus(31)
    expect(currentSessionValidity(ACCOUNT_LOWER, expiredNow)).toMatchObject({ state: 'expired' })

    const clockBack = plus(2)
    expect(currentSessionValidity(ACCOUNT_LOWER, clockBack)).toMatchObject({
      state: 'expired',
      daysLeft: 0,
    })
    expect(recordSessionValidated(ACCOUNT_LOWER, clockBack)).toBe(expiredNow.toISOString())
    expect(readLastValidatedAt(ACCOUNT_LOWER)).toBe(expiredNow.toISOString())
  })

  it('un salto de +365 días vence la sesión hasta la próxima validación online', () => {
    recordSessionValidated(ACCOUNT_LOWER, T0)
    const jump = plus(365)
    expect(currentSessionValidity(ACCOUNT_LOWER, jump)).toMatchObject({
      state: 'expired',
      daysLeft: 0,
    })

    // La siguiente validación confirmada por el servidor reinicia la ventana desde la hora observada.
    const validatedAt = recordSessionValidated(ACCOUNT_LOWER, jump)
    expect(validatedAt).toBe(jump.toISOString())
    expect(readLastValidatedAt(ACCOUNT_LOWER)).toBe(jump.toISOString())
    expect(currentSessionValidity(ACCOUNT_LOWER, jump)).toMatchObject({
      state: 'valid',
      daysLeft: 30,
    })
  })
})

describe('marcas por cuenta', () => {
  it('el id de cuenta no distingue mayúsculas', () => {
    recordSessionValidated(ACCOUNT_UPPER, T0)
    expect(sessionValidatedStorageKey(ACCOUNT_LOWER)).toBe(
      `gymlab.sessionValidated.${ACCOUNT_LOWER}`,
    )
    expect(readLastValidatedAt(ACCOUNT_LOWER)).toBe(T0.toISOString())
    expect(readLastValidatedAt(ACCOUNT_UPPER)).toBe(T0.toISOString())

    clearSessionValidated(ACCOUNT_LOWER)
    expect(readLastValidatedAt(ACCOUNT_UPPER)).toBeNull()
  })

  it('cada cuenta conserva su propia marca y se limpia solo la indicada', () => {
    recordSessionValidated(ACCOUNT_LOWER, T0)
    recordSessionValidated(ACCOUNT_B, plus(1))

    expect(readLastValidatedAt(ACCOUNT_LOWER)).toBe(T0.toISOString())
    expect(readLastValidatedAt(ACCOUNT_B)).toBe(plus(1).toISOString())
    // Cada cuenta mide su ventana desde su propia marca.
    expect(currentSessionValidity(ACCOUNT_B, plus(20))).toMatchObject({ state: 'valid', daysLeft: 11 })
    expect(currentSessionValidity(ACCOUNT_LOWER, plus(31))).toMatchObject({ state: 'expired' })

    clearSessionValidated(ACCOUNT_LOWER)
    expect(readLastValidatedAt(ACCOUNT_LOWER)).toBeNull()
    expect(readLastValidatedAt(ACCOUNT_B)).toBe(plus(1).toISOString())
  })
})
