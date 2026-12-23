// F149.2 (S6): provee la validez de la sesión a la UI y mantiene sincronizada la
// guardia única de solo lectura. No bloquea a los hijos mientras calcula: la validez
// se deriva de forma síncrona del dispositivo y de la sesión ya resuelta.
import type { ReactNode } from 'react'
import { useSessionValidityProvider } from '@/hooks/useSessionRevalidation'
import { SessionValidityContext } from '@/hooks/sessionValidityContext'

export const SessionValidityProvider = ({ children }: { children: ReactNode }) => {
  const value = useSessionValidityProvider()
  return <SessionValidityContext.Provider value={value}>{children}</SessionValidityContext.Provider>
}
