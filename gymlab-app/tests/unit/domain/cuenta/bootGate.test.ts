// Propósito: La puerta de arranque (pura) decide app con cuenta, app anónima (ventana legacy) o muro de login; la S4 nunca muestra login si hay datos anónimos aunque la cohorte diga new.
// Cubre: F149.1 T1 (S2–S5) · Ejecutar: npx vitest run tests/unit/domain/cuenta/bootGate.test.ts
import { describe, expect, it } from 'vitest'
import {
  decideBootGate,
  type BootGateInput,
  type BootGateOutcome,
} from '@/domain/bootGate'

const decide = (input: BootGateInput): BootGateOutcome => decideBootGate(input)

describe('decideBootGate', () => {
  it('con sesión local abre la app con cuenta sin importar cohorte, datos ni vínculo (C1, offline)', () => {
    const cases: BootGateInput[] = [
      { hasLocalSession: true, cohort: 'new', anonymousHasUserData: false, legacyLinked: false },
      { hasLocalSession: true, cohort: 'legacy', anonymousHasUserData: true, legacyLinked: true },
      { hasLocalSession: true, cohort: null, anonymousHasUserData: false, legacyLinked: false },
    ]
    for (const input of cases) expect(decide(input)).toBe('app-account')
  })

  it('sin sesión y con datos anónimos nunca muestra login, aunque la cohorte diga new (S4)', () => {
    expect(
      decide({
        hasLocalSession: false,
        cohort: 'new',
        anonymousHasUserData: true,
        legacyLinked: false,
      }),
    ).toBe('app-anonymous')
    expect(
      decide({
        hasLocalSession: false,
        cohort: 'new',
        anonymousHasUserData: true,
        legacyLinked: true,
      }),
    ).toBe('app-anonymous')
    expect(
      decide({
        hasLocalSession: false,
        cohort: null,
        anonymousHasUserData: true,
        legacyLinked: false,
      }),
    ).toBe('app-anonymous')
  })

  it('sin sesión, cohorte legacy sin vincular y sin datos conserva la app durante la gracia (148.3)', () => {
    expect(
      decide({
        hasLocalSession: false,
        cohort: 'legacy',
        anonymousHasUserData: false,
        legacyLinked: false,
      }),
    ).toBe('app-anonymous')
  })

  it('sin sesión, legacy ya vinculada con la base anónima vacía va al muro de login (L9b)', () => {
    expect(
      decide({
        hasLocalSession: false,
        cohort: 'legacy',
        anonymousHasUserData: false,
        legacyLinked: true,
      }),
    ).toBe('login-wall')
  })

  it('sin sesión, cohorte new (vinculada o no) o desconocida sin datos va al muro de login', () => {
    const cases: BootGateInput[] = [
      { hasLocalSession: false, cohort: 'new', anonymousHasUserData: false, legacyLinked: false },
      { hasLocalSession: false, cohort: 'new', anonymousHasUserData: false, legacyLinked: true },
      { hasLocalSession: false, cohort: null, anonymousHasUserData: false, legacyLinked: false },
      { hasLocalSession: false, cohort: null, anonymousHasUserData: false, legacyLinked: true },
    ]
    for (const input of cases) expect(decide(input)).toBe('login-wall')
  })

  it('sin auth configurada falla abierto a app-anonymous y nunca muestra el muro de login (A4)', () => {
    const cases: BootGateInput[] = [
      {
        hasLocalSession: false,
        cohort: 'new',
        anonymousHasUserData: false,
        legacyLinked: false,
        authAvailable: false,
      },
      {
        hasLocalSession: false,
        cohort: 'new',
        anonymousHasUserData: false,
        legacyLinked: true,
        authAvailable: false,
      },
      {
        hasLocalSession: false,
        cohort: 'legacy',
        anonymousHasUserData: false,
        legacyLinked: true,
        authAvailable: false,
      },
    ]
    for (const input of cases) expect(decide(input)).toBe('app-anonymous')
    // Con sesión local la cuenta sigue ganando; con datos anónimos tampoco hay muro.
    expect(
      decide({
        hasLocalSession: true,
        cohort: 'new',
        anonymousHasUserData: false,
        legacyLinked: false,
        authAvailable: false,
      }),
    ).toBe('app-account')
  })
})
