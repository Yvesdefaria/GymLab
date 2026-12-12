// F148.7 (C15): ventana de la cohorte legacy. Durante 90 días desde el corte (el release
// de F148) se puede usar la app sin cuenta; al día 91 queda en solo lectura hasta iniciar
// sesión o exportar. La cohorte nueva (o sin decidir) nunca ve la ventana. Con sesión
// iniciada la ventana no aplica: eso lo decide quien llama (149.1).
import { addLocalDays, diffLocalDays } from './dates'
import type { AccountCohort } from './accountCohort'

export const LEGACY_WINDOW_DAYS = 90

export type LegacyWindowPhase = 'none' | 'open' | 'readOnly'

export interface LegacyWindowState {
  phase: LegacyWindowPhase
  // Día de la ventana (el del corte es el 1); null si no aplica.
  day: number | null
  // Días que quedan con la app completa, incluido hoy; 0 en solo lectura.
  daysLeft: number | null
  // Fecha local en que empieza el solo lectura (día 91).
  readOnlyFrom: string | null
}

export const legacyWindowState = ({
  cohort,
  cutoverLocalDate,
  todayLocalDate,
}: {
  cohort: AccountCohort | null
  cutoverLocalDate: string
  todayLocalDate: string
}): LegacyWindowState => {
  if (cohort !== 'legacy') return { phase: 'none', day: null, daysLeft: null, readOnlyFrom: null }
  // Un reloj atrasado (hoy antes del corte) cuenta como el primer día, nunca como más tiempo.
  const day = Math.max(1, diffLocalDays(cutoverLocalDate, todayLocalDate) + 1)
  const readOnlyFrom = addLocalDays(cutoverLocalDate, LEGACY_WINDOW_DAYS)
  if (day > LEGACY_WINDOW_DAYS) return { phase: 'readOnly', day, daysLeft: 0, readOnlyFrom }
  return { phase: 'open', day, daysLeft: LEGACY_WINDOW_DAYS - day + 1, readOnlyFrom }
}
