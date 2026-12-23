// F149.1 (S2–S4): monta el árbol según la decisión de la puerta. Muro de login solo
// con la pantalla de login; app-anonymous conserva la ventana legacy; app-account usa
// la base de la cuenta sin ventana legacy.
import { Suspense, lazy, type ReactNode } from 'react'
import { useBootGate } from '@/hooks/useBootGate'
import { LoginWall } from './LoginWall'

const LegacyWindowGate = lazy(() =>
  import('@/components/legacy/LegacyWindowGate').then((m) => ({ default: m.LegacyWindowGate })),
)

export const BootGate = ({ children }: { children: ReactNode }) => {
  const gate = useBootGate()
  if (!gate) return null
  if (gate.outcome === 'login-wall') return <LoginWall />
  if (gate.outcome === 'app-anonymous') {
    return (
      <Suspense fallback={null}>
        <LegacyWindowGate>{children}</LegacyWindowGate>
      </Suspense>
    )
  }
  return <>{children}</>
}
