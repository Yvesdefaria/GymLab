// F148.4 T2: contrato de auth para la UI. El provider (hooks/AuthProvider) es el único
// que habla con data/repositories/authRepo; la UI solo consume este contexto.
import { createContext, useContext } from 'react'
import type { AuthSession, SendMagicLinkOptions, SessionRevalidationResult } from '@/domain/auth'

export interface AuthContextValue {
  session: AuthSession | null
  // F149.1: true cuando el arranque ya resolvió la sesión persistida (o falló sin
  // configuración); la puerta de arranque espera esto antes de decidir.
  booted: boolean
  // false cuando Supabase no está configurado en esta compilación (A4).
  configured: boolean
  // true cuando el enlace del correo (deep link o ?code=) venció o ya se usó (L11).
  linkError: boolean
  sendMagicLink: (email: string, options?: SendMagicLinkOptions) => Promise<void>
  verifyEmailCode: (email: string, code: string) => Promise<AuthSession>
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  // F149.2: valida la sesión online (ventana de 30 días); un error definitivo deja
  // la sesión en null y dispara el flujo de cierre de sesión.
  revalidateSession: () => Promise<SessionRevalidationResult>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export const useAuth = (): AuthContextValue => {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth requiere <AuthProvider>')
  return value
}
