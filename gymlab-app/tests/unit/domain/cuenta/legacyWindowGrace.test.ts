// Propósito: La gracia por servidor de cuentas caído dura 7 días una sola vez desde el primer fallo en solo lectura y no existe antes.
// Cubre: F148.7 S1–S2 (Q5/Q8/Q12) · Ejecutar: npx vitest run tests/unit/domain/cuenta/legacyWindowGrace.test.ts
import { describe, expect, it } from 'vitest'
import { legacyWindowState } from '@/domain/legacyWindow'
import { LEGACY_GRACE_DAYS, legacyGraceState } from '@/domain/legacyWindowGrace'

const CUT = '2027-01-10'
const open = legacyWindowState({
  cohort: 'legacy',
  cutoverLocalDate: CUT,
  todayLocalDate: '2027-04-09',
})
const readOnly = legacyWindowState({
  cohort: 'legacy',
  cutoverLocalDate: CUT,
  todayLocalDate: '2027-04-10',
})

describe('legacyGraceState', () => {
  it('dura 7 días contando el día del primer fallo', () => {
    expect(LEGACY_GRACE_DAYS).toBe(7)
    expect(
      legacyGraceState({
        window: readOnly,
        firstFailureLocalDate: '2027-04-10',
        todayLocalDate: '2027-04-10',
      }),
    ).toEqual({ daysLeft: 7, endsOn: '2027-04-16' })
    expect(
      legacyGraceState({
        window: readOnly,
        firstFailureLocalDate: '2027-04-10',
        todayLocalDate: '2027-04-16',
      }),
    ).toEqual({ daysLeft: 1, endsOn: '2027-04-16' })
  })

  it('al día siguiente de agotarse no hay gracia (una sola vez)', () => {
    expect(
      legacyGraceState({
        window: readOnly,
        firstFailureLocalDate: '2027-04-10',
        todayLocalDate: '2027-04-17',
      }),
    ).toBeNull()
    expect(
      legacyGraceState({
        window: readOnly,
        firstFailureLocalDate: '2027-04-10',
        todayLocalDate: '2027-05-01',
      }),
    ).toBeNull()
  })

  it('no hay gracia sin fallo ni antes del solo lectura', () => {
    expect(
      legacyGraceState({
        window: readOnly,
        firstFailureLocalDate: null,
        todayLocalDate: '2027-04-10',
      }),
    ).toBeNull()
    expect(
      legacyGraceState({
        window: open,
        firstFailureLocalDate: '2027-04-09',
        todayLocalDate: '2027-04-09',
      }),
    ).toBeNull()
  })
})
