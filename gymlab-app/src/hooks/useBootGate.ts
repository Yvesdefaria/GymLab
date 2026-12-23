// F149.1 (S3, S4): estado de la puerta de arranque para la UI. Espera a que el
// proveedor de auth resuelva la sesión persistida; la decisión (cohorte + datos +
// flag legacy) la hace el resolvedor de datos una sola vez por arranque.
import { useEffect, useRef, useState } from 'react'
import {
  createBootGateResolver,
  type BootGateDeps,
  type BootGateResolution,
} from '@/data/bootGate'
import { logger } from '@/lib/logger'
import { useAuth } from './authContext'

export const useBootGate = (overrides?: Partial<BootGateDeps>): BootGateResolution | null => {
  const { session, booted, configured } = useAuth()
  const resolverRef = useRef<ReturnType<typeof createBootGateResolver> | null>(null)
  if (resolverRef.current === null) {
    resolverRef.current = createBootGateResolver(overrides)
  }
  const [resolution, setResolution] = useState<BootGateResolution | null>(null)
  const hasSession = session !== null

  useEffect(() => {
    if (!booted) return
    let active = true
    const resolver = resolverRef.current
    if (!resolver) return
    resolver
      .resolve(hasSession, configured)
      .then((next) => {
        if (active) setResolution(next)
      })
      .catch((error: unknown) => {
        logger.error('boot', 'no se pudo decidir la puerta de arranque', { error })
        // Ante un fallo inesperado nunca se bloquea la app con un login que podría
        // esconder datos: con sesión sigue la cuenta; sin sesión, la app anónima.
        if (active) {
          setResolution({
            outcome: hasSession ? 'app-account' : 'app-anonymous',
            cohort: null,
            anonymousHasUserData: false,
            legacyLinked: false,
          })
        }
      })
    return () => {
      active = false
    }
  }, [booted, hasSession, configured])

  return resolution
}
