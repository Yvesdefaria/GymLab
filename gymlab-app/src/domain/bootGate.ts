// F149.1 (S2, S4): decisión pura de la puerta de arranque. No conoce React, Dexie ni
// almacenamiento: recibe los hechos ya leídos y devuelve qué árbol mostrar.
// - Con sesión local → app con la base de la cuenta, sin red (C1).
// - Sin sesión con auth no configurada → app anónima local (A4: nunca muro trabado).
// - Sin sesión con datos anónimos → NUNCA login (red de seguridad S4).
// - Sin sesión, cohorte legacy sin vincular → app normal con ventana legacy (148.3).
// - Resto (new, legacy ya vinculada, o desconocida sin datos) → muro de login (L9b).
import type { AccountCohort } from './accountCohort'

export type BootGateOutcome = 'app-account' | 'app-link' | 'app-anonymous' | 'login-wall'

export interface BootGateInput {
  // Sesión persistida presente en el dispositivo (sin necesidad de red).
  hasLocalSession: boolean
  // Cohorte guardada; null = todavía desconocida.
  cohort: AccountCohort | null
  // hasUserData(await accountCohortRepo.snapshot()) recalculado en este arranque sin sesión.
  anonymousHasUserData: boolean
  // Marca del dispositivo: la cuenta legacy ya vinculó sus datos (la escribirá 148.6).
  legacyLinked: boolean
  // false cuando el proveedor de auth no está configurado/cargado; fail open (A4).
  // Por defecto true para no cambiar llamadas existentes.
  authAvailable?: boolean
  // F150 U7: sesión con datos anónimos y vínculo sin decidir; la app sigue en la
  // base anónima hasta que la persona elija.
  linkPending?: boolean
}

export const decideBootGate = ({
  hasLocalSession,
  cohort,
  anonymousHasUserData,
  legacyLinked,
  authAvailable = true,
  linkPending = false,
}: BootGateInput): BootGateOutcome => {
  if (hasLocalSession) return linkPending ? 'app-link' : 'app-account'
  if (!authAvailable) return 'app-anonymous'
  if (anonymousHasUserData) return 'app-anonymous'
  if (cohort === 'legacy' && !legacyLinked) return 'app-anonymous'
  return 'login-wall'
}
