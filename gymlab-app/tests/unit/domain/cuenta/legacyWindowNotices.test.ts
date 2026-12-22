// Propósito: Las ventanas emergentes de la ventana legacy aparecen solo en los días aprobados (1, 60, 80, 87, 90) y la de solo lectura en el primer uso desde el día 91 (≥ 91); cada una se registra una sola vez.
// Cubre: F148.7 S1–S2, S4 (Q3, Q11, L4) · Ejecutar: npx vitest run tests/unit/domain/cuenta/legacyWindowNotices.test.ts
import { describe, expect, it } from 'vitest'
import { addLocalDays } from '@/domain/dates'
import { legacyWindowState } from '@/domain/legacyWindow'
import {
  LEGACY_POPUP_DAYS,
  legacyPopupForWindow,
  markLegacyPopupSeen,
  parseSeenLegacyPopups,
} from '@/domain/legacyWindowNotices'

const CUT = '2027-01-10'
const stateAt = (day: number) =>
  legacyWindowState({ cohort: 'legacy', cutoverLocalDate: CUT, todayLocalDate: addLocalDays(CUT, day - 1) })

describe('legacyPopupForWindow', () => {
  it('muestra las ventanas emergentes en los días 1, 60, 80, 87 y 90 mientras está abierta', () => {
    expect([...LEGACY_POPUP_DAYS]).toEqual([1, 60, 80, 87, 90])
    expect(legacyPopupForWindow(stateAt(1))).toBe('day1')
    expect(legacyPopupForWindow(stateAt(60))).toBe('day60')
    expect(legacyPopupForWindow(stateAt(80))).toBe('day80')
    expect(legacyPopupForWindow(stateAt(87))).toBe('day87')
    expect(legacyPopupForWindow(stateAt(90))).toBe('day90')
  })

  it('muestra la ventana de solo lectura en todo día ≥ 91 (primera apertura desde el día 91)', () => {
    for (const day of [91, 92, 93, 120]) {
      expect(legacyPopupForWindow(stateAt(day)), `día ${day}`).toBe('readOnlyDay91')
    }
  })

  it('no muestra ninguna ventana emergente otros días ni para la cohorte nueva', () => {
    for (const day of [2, 59, 61, 79, 81, 86, 88, 89]) {
      expect(legacyPopupForWindow(stateAt(day)), `día ${day}`).toBeNull()
    }
    expect(
      legacyPopupForWindow({
        phase: 'none',
        day: null,
        daysLeft: null,
        readOnlyFrom: null,
      }),
    ).toBeNull()
  })

  it('una ventana emergente vista no vuelve a mostrarse', () => {
    const seen = markLegacyPopupSeen([], 'day1')
    expect(parseSeenLegacyPopups(JSON.stringify(seen))).toEqual(['day1'])
    expect(markLegacyPopupSeen(seen, 'day1')).toEqual(['day1'])
    expect(markLegacyPopupSeen(seen, 'day60')).toEqual(['day1', 'day60'])
    expect(parseSeenLegacyPopups(null)).toEqual([])
    expect(parseSeenLegacyPopups('{mal')).toEqual([])
  })
})
