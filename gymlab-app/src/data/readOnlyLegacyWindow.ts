// F148.7: puente de datos de la ventana legacy. Lee la cohorte decidida y calcula el
// estado con el reloj monotónico cuando corresponde. Nadie lo llama con el interruptor
// apagado (el provider no se monta), así que el arranque publicado no lee meta nueva.
import { toLocalDateStr } from '@/domain/dates'
import { legacyWindowState, type LegacyWindowState } from '@/domain/legacyWindow'
import { legacyWindowStateNow } from './legacyWindowClock'
import { accountCohortRepo } from './repositories/dexie/accountCohortRepo'

export const NO_LEGACY_WINDOW: LegacyWindowState = {
  phase: 'none',
  day: null,
  daysLeft: null,
  readOnlyFrom: null,
}

export const readLegacyWindowState = async (): Promise<LegacyWindowState> => {
  const stored = await accountCohortRepo.getStored()
  if (!stored) return legacyWindowState({ cohort: null, cutoverLocalDate: '', todayLocalDate: '' })
  if (stored.cohort !== 'legacy') {
    return legacyWindowState({ cohort: stored.cohort, cutoverLocalDate: '', todayLocalDate: '' })
  }
  const decided = new Date(stored.decidedAt)
  if (Number.isNaN(decided.getTime())) return NO_LEGACY_WINDOW
  return legacyWindowStateNow({
    cohort: 'legacy',
    cutoverLocalDate: toLocalDateStr(decided),
  })
}
