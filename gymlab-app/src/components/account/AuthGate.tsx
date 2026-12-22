// F148.4 T2: puerta lazy del provider de auth. Solo App la monta con el interruptor
// encendido: apagado el chunk (y authRepo/Supabase) no se descarga.
import type { ReactNode } from 'react'
import { AuthProvider } from '@/hooks/AuthProvider'

export const AuthGate = ({ children }: { children: ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
)
