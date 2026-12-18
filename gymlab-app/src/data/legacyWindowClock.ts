// F149.2 + F148.7: la ventana legacy cuenta los días con el reloj que no retrocede. Comparte
// la hora más alta vista con el reloj de sesión (`gymlab.sessionClockHighest`), así que
// atrasar la hora del teléfono no devuelve días de la ventana.
import { observeNow } from './sessionClock'
import { toLocalDateStr } from '@/domain/dates'
import { legacyWindowState, type LegacyWindowState } from '@/domain/legacyWindow'
import type { AccountCohort } from '@/domain/accountCohort'

export const legacyWindowStateNow = ({
  cohort,
  cutoverLocalDate,
  now = new Date(),
}: {
  cohort: AccountCohort | null
  cutoverLocalDate: string
  now?: Date
}): LegacyWindowState =>
  legacyWindowState({ cohort, cutoverLocalDate, todayLocalDate: toLocalDateStr(observeNow(now)) })
