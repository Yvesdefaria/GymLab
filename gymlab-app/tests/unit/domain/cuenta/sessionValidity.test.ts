// Propósito: La sesión offline se revalida online cada 30 días; los últimos 7 días se avisa y, vencida sin red, la app queda en solo lectura (nunca pierde datos).
// Cubre: F149.2
// F149.2: la sesión offline se revalida online cada 30 días; los últimos 7 días se avisa
// y, vencida sin red, la app queda en solo lectura (nunca pierde datos).
import { describe, expect, it } from 'vitest'
import {
  REVALIDATION_DAYS,
  REVALIDATION_WARNING_DAYS,
  monotonicNow,
  sessionValidity,
} from '@/domain/sessionValidity'

const at = (lastValidatedAt: string | null, now: string) => sessionValidity({ lastValidatedAt, now: new Date(now) })
const LAST = '2027-01-01T10:00:00.000Z'

describe('sessionValidity', () => {
  it('30 días de validez con aviso en los últimos 7', () => {
    expect(REVALIDATION_DAYS).toBe(30)
    expect(REVALIDATION_WARNING_DAYS).toBe(7)
  })

  it('recién validada está vigente', () => {
    expect(at(LAST, '2027-01-01T10:00:00.000Z')).toEqual({
      state: 'valid',
      daysLeft: 30,
      expiresAt: '2027-01-31T10:00:00.000Z',
    })
  })

  it('a falta de más de 7 días sigue vigente sin aviso', () => {
    expect(at(LAST, '2027-01-23T10:00:00.000Z')).toMatchObject({ state: 'valid', daysLeft: 8 })
  })

  it('en los últimos 7 días avisa', () => {
    expect(at(LAST, '2027-01-24T10:00:00.000Z')).toMatchObject({ state: 'warning', daysLeft: 7 })
    expect(at(LAST, '2027-01-31T09:59:59.000Z')).toMatchObject({ state: 'warning', daysLeft: 1 })
  })

  it('a los 30 días exactos vence', () => {
    expect(at(LAST, '2027-01-31T10:00:00.000Z')).toMatchObject({ state: 'expired', daysLeft: 0 })
  })

  it('sin validación registrada cuenta como vencida', () => {
    expect(at(null, '2027-01-01T10:00:00.000Z')).toEqual({ state: 'expired', daysLeft: 0, expiresAt: null })
  })

  it('un reloj atrasado (ahora antes de la validación) no regala días', () => {
    expect(at(LAST, '2026-12-01T10:00:00.000Z')).toMatchObject({ state: 'valid', daysLeft: 30 })
  })

  it('una fecha de validación inválida cuenta como vencida', () => {
    expect(at('no-es-fecha', '2027-01-01T10:00:00.000Z')).toMatchObject({ state: 'expired', expiresAt: null })
  })
})

describe('monotonicNow', () => {
  it('un reloj atrasado conserva la hora más alta vista', () => {
    const highest = new Date('2027-01-31T10:00:00.000Z')
    const back = new Date('2027-01-01T10:00:00.000Z')
    expect(monotonicNow(back, highest).getTime()).toBe(highest.getTime())
  })

  it('un reloj adelantado avanza la hora observada', () => {
    const highest = new Date('2027-01-01T10:00:00.000Z')
    const forward = new Date('2027-01-02T10:00:00.000Z')
    expect(monotonicNow(forward, highest).getTime()).toBe(forward.getTime())
  })

  it('sin hora más alta o con una inválida usa la hora actual', () => {
    const now = new Date('2027-01-01T10:00:00.000Z')
    expect(monotonicNow(now, null).getTime()).toBe(now.getTime())
    expect(monotonicNow(now, new Date('no-es-fecha')).getTime()).toBe(now.getTime())
  })

  it('con la hora actual inválida usa la hora más alta si es válida', () => {
    const highest = new Date('2027-01-31T10:00:00.000Z')
    expect(monotonicNow(new Date('no-es-fecha'), highest).getTime()).toBe(highest.getTime())
  })

  it('con ambas horas inválidas devuelve una fecha inválida sin lanzar', () => {
    expect(monotonicNow(new Date('no-es-fecha'), null).getTime()).toBeNaN()
    expect(monotonicNow(new Date('no-es-fecha'), new Date('no-es-fecha')).getTime()).toBeNaN()
  })
})
