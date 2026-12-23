// F149.2 (S6): última validación online de la sesión por cuenta. Vive en localStorage
// del dispositivo (clave en contracts/storage), fuera de Dexie: nunca guarda tokens ni
// datos del usuario. Solo se escribe cuando el servidor confirma la sesión (authRepo);
// aquí nunca se marca con el reloj del dispositivo por sí solo.
import { STORAGE_KEYS } from '@/contracts/storage'
import type { SessionRevalidationResult } from '@/domain/auth'
import { sessionValidity, type SessionValidity } from '@/domain/sessionValidity'
import { observeNow } from './sessionClock'
import type { AuthRepository } from './repositories/types'

// F149.2: el repositorio de auth suma la revalidación online sin tocar el contrato base
// de data/repositories/types.ts; authRepo y AuthProvider usan esta extensión.
export interface RevalidatingAuthRepository extends AuthRepository {
  revalidateSession(): Promise<SessionRevalidationResult>
}

type RevalidationStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// Leer la propiedad global puede lanzar SecurityError: cuenta como «sin storage».
const defaultStorage = (): RevalidationStorage | undefined => {
  try {
    return typeof globalThis.localStorage === 'undefined' ? undefined : globalThis.localStorage
  } catch {
    return undefined
  }
}

export const sessionValidatedStorageKey = (accountId: string): string =>
  `${STORAGE_KEYS.sessionValidatedPrefix}${accountId.trim().toLowerCase()}`

// Ausente, corrupto o storage bloqueado cuenta como «sin validación registrada».
export const readLastValidatedAt = (
  accountId: string | null | undefined,
  storage: RevalidationStorage | undefined = defaultStorage(),
): string | null => {
  if (!accountId?.trim()) return null
  try {
    const raw = storage?.getItem(sessionValidatedStorageKey(accountId)) ?? null
    if (raw === null) return null
    const parsed = Date.parse(raw)
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString()
  } catch {
    return null
  }
}

const writeLastValidatedAt = (
  accountId: string,
  iso: string,
  storage: RevalidationStorage | undefined,
): void => {
  try {
    storage?.setItem(sessionValidatedStorageKey(accountId), iso)
  } catch {
    // Storage bloqueado: la marca no persiste, pero la sesión validada sigue en memoria.
  }
}

// Registra una validación confirmada por el servidor con el reloj monótono: atrasar la
// hora del teléfono no puede escribir una marca anterior a la hora más alta ya vista.
export const recordSessionValidated = (
  accountId: string,
  now: Date = new Date(),
  storage: RevalidationStorage | undefined = defaultStorage(),
): string | null => {
  if (!accountId?.trim()) return null
  const observed = observeNow(now, storage)
  if (Number.isNaN(observed.getTime())) return null
  const iso = observed.toISOString()
  // La marca por cuenta tampoco retrocede.
  const previous = readLastValidatedAt(accountId, storage)
  if (previous !== null && Date.parse(previous) > Date.parse(iso)) return previous
  writeLastValidatedAt(accountId, iso, storage)
  return iso
}

// F149.2 (verify L6): la revalidación AUTOMÁTICA (arranque, primer plano, vuelta de
// red) no repite la vuelta al servidor si la última validación confirmada es reciente.
// «Reconectar» manual y los estados warning/vencido no pasan por este throttle.
export const AUTO_REVALIDATION_THROTTLE_MS = 12 * 60 * 60 * 1000

export const isAutoRevalidationDue = (lastValidatedAt: string | null, now: Date): boolean => {
  if (lastValidatedAt === null) return true
  const last = Date.parse(lastValidatedAt)
  if (Number.isNaN(last)) return true
  return now.getTime() - last >= AUTO_REVALIDATION_THROTTLE_MS
}

// Cierre de sesión de esa cuenta: se borra solo su marca (las demás cuentas siguen).
export const clearSessionValidated = (
  accountId: string | null | undefined,
  storage: RevalidationStorage | undefined = defaultStorage(),
): void => {
  if (!accountId?.trim()) return
  try {
    storage?.removeItem(sessionValidatedStorageKey(accountId))
  } catch {
    // Storage bloqueado: no hay nada que limpiar.
  }
}

// Validez calculada con la hora más alta observada (nunca con el reloj crudo).
export const currentSessionValidity = (
  accountId: string | null | undefined,
  now: Date = new Date(),
  storage: RevalidationStorage | undefined = defaultStorage(),
): SessionValidity => {
  if (!accountId?.trim()) return { state: 'expired', daysLeft: 0, expiresAt: null }
  const observedNow = observeNow(now, storage)
  return sessionValidity({ lastValidatedAt: readLastValidatedAt(accountId, storage), now: observedNow })
}
