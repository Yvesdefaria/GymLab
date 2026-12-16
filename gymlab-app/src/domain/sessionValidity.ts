// F149.2: validez de la sesión offline (estilo Steam). Tras un inicio de sesión online,
// la app funciona sin red; la sesión se revalida online cada 30 días, se avisa en los
// últimos 7 y, vencida sin red, la app queda en solo lectura (nunca pierde datos).
export const REVALIDATION_DAYS = 30
export const REVALIDATION_WARNING_DAYS = 7

const DAY_MS = 86_400_000

export type SessionValidityState = 'valid' | 'warning' | 'expired'

export interface SessionValidity {
  state: SessionValidityState
  // Días que quedan; un día parcial cuenta como día (el último segundo muestra 1).
  daysLeft: number
  expiresAt: string | null
}

// F149.2: reloj monotónico. Si el teléfono atrasa la hora, la validez no debe volver a
// quedar vigente: se usa siempre la hora más alta ya observada.
export const monotonicNow = (now: Date, highestSeen: Date | null): Date => {
  const nowMs = now.getTime()
  if (Number.isNaN(nowMs)) {
    return highestSeen !== null && !Number.isNaN(highestSeen.getTime()) ? highestSeen : now
  }
  if (highestSeen === null) return now
  const seenMs = highestSeen.getTime()
  return !Number.isNaN(seenMs) && seenMs > nowMs ? highestSeen : now
}

export const sessionValidity = ({
  lastValidatedAt,
  now,
}: {
  lastValidatedAt: string | null
  now: Date
}): SessionValidity => {
  const last = lastValidatedAt === null ? Number.NaN : Date.parse(lastValidatedAt)
  if (Number.isNaN(last)) return { state: 'expired', daysLeft: 0, expiresAt: null }
  const expires = last + REVALIDATION_DAYS * DAY_MS
  const expiresAt = new Date(expires).toISOString()
  // Un reloj atrasado no regala días: lo que queda nunca supera los 30.
  const remaining = Math.min(expires - now.getTime(), REVALIDATION_DAYS * DAY_MS)
  if (remaining <= 0) return { state: 'expired', daysLeft: 0, expiresAt }
  const daysLeft = Math.ceil(remaining / DAY_MS)
  const state = remaining <= REVALIDATION_WARNING_DAYS * DAY_MS ? 'warning' : 'valid'
  return { state, daysLeft, expiresAt }
}
