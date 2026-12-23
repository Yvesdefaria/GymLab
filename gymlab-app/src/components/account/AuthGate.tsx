// F148.4 T2 + F149.1: puerta lazy del provider de auth y de la puerta de arranque.
// Solo App la monta con el interruptor encendido: apagado el chunk (y authRepo,
// Supabase y el cableado de cohorte) no se descarga.
import type { ReactNode } from 'react'
import { AuthProvider } from '@/hooks/AuthProvider'
import { BootGate } from './BootGate'

export const AuthGate = ({ children }: { children: ReactNode }) => (
  <AuthProvider>
    <BootGate>{children}</BootGate>
  </AuthProvider>
)
