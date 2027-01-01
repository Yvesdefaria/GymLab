// Propósito: F150 U7 L6 — el onboarding espera a que termine la primera descarga (espera S11) y aparece solo si la cuenta no lo tiene hecho; sin espera (cuenta nueva vacía) se muestra de inmediato y un valor aún cargando nunca parpadea el wizard.
// Cubre: F150 U7 (S11, L6) · Ejecutar: npx vitest run tests/unit/domain/onboarding/onboardingHold.test.ts
import { describe, expect, it } from 'vitest'
import { shouldShowOnboarding } from '@/domain/onboarding'

describe('F150 U7 L6 · onboarding tras la primera descarga', () => {
  it('se muestra cuando no está hecho, sin entrenos y sin espera activa', () => {
    expect(shouldShowOnboarding({ done: false, workoutCount: 0, initialPullHeld: false })).toBe(true)
  })

  it('espera mientras la primera descarga está retenida', () => {
    expect(shouldShowOnboarding({ done: false, workoutCount: 0, initialPullHeld: true })).toBe(false)
  })

  it('no aparece si la cuenta ya lo tenía hecho aunque la descarga traiga cero entrenos', () => {
    expect(shouldShowOnboarding({ done: true, workoutCount: 0, initialPullHeld: false })).toBe(false)
  })

  it('no aparece con historial ni mientras el estado todavía carga', () => {
    expect(shouldShowOnboarding({ done: false, workoutCount: 2, initialPullHeld: false })).toBe(false)
    expect(shouldShowOnboarding({ done: undefined, workoutCount: 0, initialPullHeld: false })).toBe(false)
    expect(shouldShowOnboarding({ done: false, workoutCount: 0, initialPullHeld: undefined })).toBe(false)
  })
})
