// F148.7 (S2): provee el estado de la ventana legacy cuando el interruptor está encendido.
// Mientras lee la cohorte no monta hijos, así ninguna escritura corre antes de saber si
// la app está en solo lectura.
import type { ReactNode } from 'react'
import { LegacyWindowContext } from '@/hooks/legacyWindowContext'
import { useLegacyWindowProvider, type LegacyWindowProviderInput } from '@/hooks/useLegacyWindow'

export const LegacyWindowProvider = ({
  children,
  ...input
}: LegacyWindowProviderInput & { children: ReactNode }) => {
  const value = useLegacyWindowProvider(input)
  if (!value) return null
  return <LegacyWindowContext.Provider value={value}>{children}</LegacyWindowContext.Provider>
}
