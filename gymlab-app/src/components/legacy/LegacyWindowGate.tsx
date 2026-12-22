// F148.7 (S2–S3): puerta única del interruptor. Apagado no monta el provider ni toca
// cohorte/almacenamiento legacy; encendido (solo tests hasta 148.4) envuelve la app.
import type { ReactNode } from 'react'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { LegacyWindowProvider } from './LegacyWindowProvider'

export const LegacyWindowGate = ({ children }: { children: ReactNode }) =>
  accountsUiEnabled() ? <LegacyWindowProvider>{children}</LegacyWindowProvider> : <>{children}</>
