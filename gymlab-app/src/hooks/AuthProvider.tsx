// F148.4 T2 (S3, S4, S6, A3, A4): provider de auth detrás del interruptor. Al montar
// carga el cliente (canjea el ?code= PKCE del enlace por correo), suscribe
// onSessionChange y aplica la sesión a la base activa. Sin configuración no rompe:
// deshabilita el login y la app sigue funcionando con la base local.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { applySessionWithLink } from '@/data/accountSessionLink'
import { LegacyLinkProvider } from './LegacyLinkProvider'
import { authRepo } from '@/data/repositories/authRepo'
import {
  clearSessionValidated,
  type RevalidatingAuthRepository,
} from '@/data/sessionRevalidation'
import {
  AuthError,
  type AuthSession,
  type SendMagicLinkOptions,
  type SessionRevalidationResult,
} from '@/domain/auth'
import { AuthContext, type AuthContextValue } from './authContext'

// A4: acepta tanto la instancia de AuthError como un error con el mismo código
// (p. ej. repositorios de prueba en otro contexto de módulos).
const isNotConfiguredError = (error: unknown): boolean =>
  error instanceof AuthError
    ? error.code === 'not-configured'
    : typeof error === 'object' &&
      error !== null &&
      (error as { code?: unknown }).code === 'not-configured'

export interface AuthProviderProps {
  children: ReactNode
  repo?: RevalidatingAuthRepository
  apply?: (session: AuthSession | null) => unknown
}

export const AuthProvider = ({
  children,
  repo = authRepo,
  apply = applySessionWithLink,
}: AuthProviderProps) => {
  const [session, setSession] = useState<AuthSession | null>(null)
  // F149.1: la puerta espera a que termine la primera lectura de la sesión persistida.
  const [booted, setBooted] = useState(false)
  const [configured, setConfigured] = useState(true)
  // F148.4 T5 (L11): aviso de enlace vencido o ya usado.
  const [linkError, setLinkError] = useState(false)
  // Evita aplicar dos veces la misma sesión (onSessionChange + getSession inicial):
  // applySession recargaría de nuevo si el id todavía no se leyó en este arranque.
  const lastApplied = useRef<string | null | undefined>(undefined)

  const deliver = useCallback(
    (next: AuthSession | null) => {
      setSession(next)
      if (next) setLinkError(false)
      const key = next?.userId.toLowerCase() ?? null
      if (lastApplied.current === key) return
      lastApplied.current = key
      try {
        const result = apply(next)
        if (result && typeof (result as Promise<unknown>).catch === 'function') {
          void (result as Promise<unknown>).catch(() => undefined)
        }
      } catch {
        // Id inválido en una sesión corrupta: applySession lanza antes de recargar y la
        // base activa no cambia.
      }
    },
    [apply],
  )

  useEffect(() => {
    let active = true
    const onSession = (next: AuthSession | null) => {
      if (active) deliver(next)
    }
    let unsubscribe: (() => void) | null = null
    let unsubscribeLinkError: (() => void) | null = null
    try {
      unsubscribe = repo.onSessionChange(onSession)
      unsubscribeLinkError = repo.onLinkError(() => {
        if (active) setLinkError(true)
      })
    } catch {
      // A4: sin variables de entorno el repo lanza not-configured al suscribirse;
      // cualquier otro fallo al suscribirse también deja el login deshabilitado.
      setConfigured(false)
      setBooted(true)
      return () => {
        active = false
      }
    }
    // A3: cargar el cliente al arrancar canjea el código PKCE del enlace por correo.
    void repo
      .getSession()
      .then((current) => {
        if (!active) return
        setConfigured(true)
        deliver(current)
      })
      .catch((error: unknown) => {
        if (!active) return
        if (isNotConfiguredError(error)) {
          // A4: mismas actualizaciones en el mismo tick para no mostrar nunca un muro
          // de login con la auth ausente.
          setConfigured(false)
          setBooted(true)
        } else {
          setConfigured(true)
        }
      })
      .finally(() => {
        if (active) setBooted(true)
      })
    return () => {
      active = false
      unsubscribe?.()
      unsubscribeLinkError?.()
    }
  }, [repo, deliver])

  const sendMagicLink = useCallback(
    (email: string, options?: SendMagicLinkOptions) => repo.sendMagicLink(email, options),
    [repo],
  )
  const verifyEmailCode = useCallback(
    async (email: string, code: string) => {
      const next = await repo.verifyEmailCode(email, code)
      deliver(next)
      return next
    },
    [repo, deliver],
  )
  const signInWithGoogle = useCallback(() => repo.signInWithGoogle(), [repo])
  const signOut = useCallback(async () => {
    await repo.signOut()
    // F149.2: la marca de validación se borra al cerrar sesión de esa cuenta.
    if (session) clearSessionValidated(session.userId)
    // Fallback si el proveedor no emitió SIGNED_OUT: vuelve a la base anónima.
    deliver(null)
  }, [repo, session, deliver])
  const revalidateSession = useCallback(async (): Promise<SessionRevalidationResult> => {
    const result = await repo.revalidateSession()
    // Error definitivo de sesión: mismo flujo de cierre de sesión que un SIGNED_OUT.
    if (result.status === 'signed-out') deliver(null)
    return result
  }, [repo, deliver])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      booted,
      configured,
      linkError,
      sendMagicLink,
      verifyEmailCode,
      signInWithGoogle,
      signOut,
      revalidateSession,
    }),
    [
      session,
      booted,
      configured,
      linkError,
      sendMagicLink,
      verifyEmailCode,
      signInWithGoogle,
      signOut,
      revalidateSession,
    ],
  )
  return (
    <AuthContext.Provider value={value}>
      {accountsUiEnabled() ? (
        <LegacyLinkProvider>{children}</LegacyLinkProvider>
      ) : (
        children
      )}
    </AuthContext.Provider>
  )
}
