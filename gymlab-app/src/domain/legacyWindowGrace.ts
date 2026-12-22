// F148.7 (Q5/Q8/Q12): 7 días de gracia una sola vez desde el primer fallo de conexión
// con el servidor de cuentas estando en solo lectura. El detector de red vive en 148.4;
// acá solo se calcula la ventana a partir de la fecha del primer fallo guardada.
import { addLocalDays, diffLocalDays } from './dates'
import type { LegacyWindowState } from './legacyWindow'

export const LEGACY_GRACE_DAYS = 7

export interface LegacyGraceState {
  daysLeft: number
  endsOn: string
}

export const legacyGraceState = ({
  window,
  firstFailureLocalDate,
  todayLocalDate,
}: {
  window: LegacyWindowState
  firstFailureLocalDate: string | null
  todayLocalDate: string
}): LegacyGraceState | null => {
  if (window.phase !== 'readOnly' || firstFailureLocalDate === null) return null
  const elapsed = diffLocalDays(firstFailureLocalDate, todayLocalDate)
  if (elapsed < 0 || elapsed >= LEGACY_GRACE_DAYS) return null
  return {
    daysLeft: LEGACY_GRACE_DAYS - elapsed,
    endsOn: addLocalDays(firstFailureLocalDate, LEGACY_GRACE_DAYS - 1),
  }
}
