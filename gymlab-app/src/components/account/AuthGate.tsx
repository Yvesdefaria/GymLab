// F148.4 T2 + F149.1: puerta lazy del provider de auth y de la puerta de arranque.
// Solo App la monta con el interruptor encendido: apagado el chunk (y authRepo,
// Supabase y el cableado de cohorte) no se descarga.
// F150 U6: con sesión abre además el host del programador de sync, diferido y
// dentro de BootGate; sin sesión no se importa nada de sync ni se escucha.
import { Suspense, lazy, type ReactNode } from 'react'
import { AuthProvider } from '@/hooks/AuthProvider'
import { useAuth } from '@/hooks/authContext'
import { BootGate } from './BootGate'
import { SessionValidityProvider } from './SessionValidityProvider'

const SyncHost = lazy(() =>
  import('./SyncHost').then((m) => ({ default: m.SyncHost })),
)

const SyncHostGate = () => {
  const { session } = useAuth()
  if (!session) return null
  return (
    <Suspense fallback={null}>
      <SyncHost key={session.userId.toLowerCase()} />
    </Suspense>
  )
}

export const AuthGate = ({ children }: { children: ReactNode }) => (
  <AuthProvider>
    <SessionValidityProvider>
      <BootGate>
        <SyncHostGate />
        {children}
      </BootGate>
    </SessionValidityProvider>
  </AuthProvider>
)
