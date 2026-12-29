// F148.7 (Q5/Q8): fecha del primer fallo con el servidor de cuentas. Se guarda una sola
// vez: los fallos siguientes no renuevan los 7 días. Usa el reloj que no retrocede, así que
// atrasar la hora del teléfono tampoco los alarga.
import { STORAGE_KEYS } from '@/contracts/storage'
import { toLocalDateStr } from '@/domain/dates'
import { observeNow } from './sessionClock'

export const legacyGraceToday = (): string => toLocalDateStr(observeNow(new Date()))

export const readLegacyGraceFirstFailure = (): string | null => {
  try {
    const value = localStorage.getItem(STORAGE_KEYS.legacyGraceFirstFailure)
    return value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
  } catch {
    return null
  }
}

// Devuelve la fecha vigente: la que ya había o la de hoy.
export const recordLegacyGraceFailure = (): string => {
  const existing = readLegacyGraceFirstFailure()
  if (existing !== null) return existing
  const today = legacyGraceToday()
  try {
    localStorage.setItem(STORAGE_KEYS.legacyGraceFirstFailure, today)
  } catch {
    // Storage bloqueado: la gracia vale durante esta sesión.
  }
  return today
}
