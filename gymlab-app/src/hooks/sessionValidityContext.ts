// F149.2 (S6): contrato de la validez de la sesión para la UI. El provider
// (components/account/SessionValidityProvider) la calcula y la guardia de solo lectura
// la aplica; los avisos de «Más» y de la home solo consumen este contexto.
import { createContext, useContext } from 'react'
import type { SessionValidityState } from '@/domain/sessionValidity'

export type SessionRevalidateOutcome = 'validated' | 'offline' | 'error' | 'signed-out'

export interface SessionValidityValue {
  state: SessionValidityState
  daysLeft: number
  expiresAt: string | null
  revalidating: boolean
  // Acción «Reconectar»: intenta validar online ahora y devuelve qué pasó.
  revalidate: () => Promise<SessionRevalidateOutcome>
}

export const SessionValidityContext = createContext<SessionValidityValue | null>(null)

export const useSessionValidity = (): SessionValidityValue | null =>
  useContext(SessionValidityContext)
