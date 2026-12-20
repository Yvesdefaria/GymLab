// Propósito: La cohorte legacy usa la app sin cuenta durante 90 días desde el corte y pasa a solo lectura al día 91.
// Cubre: F148.7 (C15)
// F148.7 (C15): la cohorte legacy usa la app sin cuenta durante 90 días desde el corte y
// pasa a solo lectura al día 91. La cohorte nueva nunca ve la ventana.
import { describe, expect, it } from 'vitest'
import { LEGACY_WINDOW_DAYS, legacyWindowState } from '@/domain/legacyWindow'

const CUT = '2027-01-10'
const at = (today: string, cohort: 'new' | 'legacy' | null = 'legacy') =>
  legacyWindowState({ cohort, cutoverLocalDate: CUT, todayLocalDate: today })

describe('legacyWindowState', () => {
  it('la ventana dura 90 días', () => {
    expect(LEGACY_WINDOW_DAYS).toBe(90)
  })

  it('el día del corte es el día 1, con 90 días por delante', () => {
    expect(at('2027-01-10')).toEqual({ phase: 'open', day: 1, daysLeft: 90, readOnlyFrom: '2027-04-10' })
  })

  it('el día 90 sigue abierto y es el último', () => {
    expect(at('2027-04-09')).toMatchObject({ phase: 'open', day: 90, daysLeft: 1 })
  })

  it('el día 91 pasa a solo lectura', () => {
    expect(at('2027-04-10')).toEqual({ phase: 'readOnly', day: 91, daysLeft: 0, readOnlyFrom: '2027-04-10' })
  })

  it('mucho después sigue en solo lectura', () => {
    expect(at('2028-06-01')).toMatchObject({ phase: 'readOnly', daysLeft: 0 })
  })

  it('una fecha anterior al corte (reloj atrasado) cuenta como día 1', () => {
    expect(at('2026-12-31')).toMatchObject({ phase: 'open', day: 1, daysLeft: 90 })
  })

  it('la cohorte nueva o sin decidir nunca ve la ventana', () => {
    for (const cohort of ['new', null] as const) {
      expect(at('2027-06-01', cohort)).toEqual({ phase: 'none', day: null, daysLeft: null, readOnlyFrom: null })
    }
  })

  it('los cambios de horario no corren el día 91', () => {
    // Corte antes del cambio de hora de marzo (Europa) y fin después del de octubre.
    const s = legacyWindowState({ cohort: 'legacy', cutoverLocalDate: '2027-03-20', todayLocalDate: '2027-06-18' })
    expect(s).toMatchObject({ phase: 'readOnly', day: 91, readOnlyFrom: '2027-06-18' })
    const o = legacyWindowState({ cohort: 'legacy', cutoverLocalDate: '2027-10-20', todayLocalDate: '2028-01-17' })
    expect(o).toMatchObject({ phase: 'open', day: 90 })
  })

  it('respeta los años bisiestos al calcular el día 91', () => {
    expect(
      legacyWindowState({ cohort: 'legacy', cutoverLocalDate: '2028-01-15', todayLocalDate: '2028-01-15' }).readOnlyFrom,
    ).toBe('2028-04-14')
  })
})
