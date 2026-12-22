// F148.4 (S2, S6): implementación real de AuthRepository sobre Supabase EU.
// El SDK se carga recién en el primer uso (import dinámico): con el interruptor apagado
// no está en la entrada ni se descarga. Hacia afuera solo viaja AuthSession, nunca tokens.
import type { Session as SupabaseSession, SupabaseClient, SupportedStorage } from '@supabase/supabase-js'
import { AuthError, isValidEmail, normalizeEmail, type AuthSession } from '@/domain/auth'
import type { AuthRepository } from './types'

export interface AuthRepoEnv {
  url?: string
  anonKey?: string
}

export interface AuthRepoDeps {
  // Almacenamiento de la sesión del SDK. En web se usa el default (localStorage);
  // punto de inyección para el almacenamiento seguro de Android (T3, no implementado acá).
  storage?: SupportedStorage
  // Lectura de configuración; por defecto VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
  readEnv?: () => AuthRepoEnv
  // URL a la que vuelve el enlace por correo / OAuth; por defecto la raíz de la app.
  redirectTo?: () => string
}

const readViteEnv = (): AuthRepoEnv => ({
  url: import.meta.env.VITE_SUPABASE_URL,
  anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
})

const defaultRedirectTo = (): string => `${window.location.origin}/`

// Una clave secreta (`sb_secret_…`) o service_role nunca debe llegar al cliente: si alguien
// la pone por error en VITE_SUPABASE_ANON_KEY, se trata como no configurado.
const isSecretKey = (key: string): boolean =>
  key.startsWith('sb_secret_') || /"role"\s*:\s*"service_role"/.test(decodeJwtPayload(key))

const decodeJwtPayload = (key: string): string => {
  const payload = key.split('.')[1]
  if (!payload) return ''
  try {
    return atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
  } catch {
    return ''
  }
}

const isConfigured = (env: AuthRepoEnv): boolean => {
  const key = env.anonKey?.trim()
  return Boolean(env.url?.trim() && key && !isSecretKey(key))
}

const statusOf = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const status = (error as { status?: unknown }).status
  return typeof status === 'number' ? status : undefined
}

// Traduce errores del SDK a códigos propios sin arrastrar mensajes crudos (podrían
// incluir correo u otros datos) hacia afuera.
export const mapAuthError = (error: unknown): AuthError => {
  if (error instanceof AuthError) return error
  const status = statusOf(error)
  if (status === undefined) {
    const name =
      typeof error === 'object' && error !== null
        ? String((error as { name?: unknown }).name ?? '')
        : ''
    if (name === 'AuthRetryableFetchError' || name === 'TypeError') return new AuthError('network')
    return new AuthError('unknown')
  }
  if (status === 0) return new AuthError('network')
  if (status >= 400) return new AuthError('server')
  return new AuthError('unknown')
}

// Única conversión hacia afuera: solo id, correo y vencimiento (sin access/refresh token).
const toAuthSession = (session: SupabaseSession): AuthSession => {
  const expiresAt =
    session.expires_at ?? Math.floor(Date.now() / 1000) + (session.expires_in ?? 0)
  return {
    userId: session.user.id,
    email: session.user.email ?? null,
    expiresAt: new Date(expiresAt * 1000).toISOString(),
  }
}

export const createSupabaseAuthRepository = (deps: AuthRepoDeps = {}): AuthRepository => {
  const readEnv = deps.readEnv ?? readViteEnv
  const redirectTo = deps.redirectTo ?? defaultRedirectTo
  let clientPromise: Promise<SupabaseClient> | null = null

  const loadClient = (): Promise<SupabaseClient> => {
    const env = readEnv()
    if (!isConfigured(env)) return Promise.reject(new AuthError('not-configured'))
    if (!clientPromise) {
      const url = env.url!.trim()
      const anonKey = env.anonKey!.trim()
      clientPromise = import('@supabase/supabase-js')
        .then(({ createClient }) =>
          createClient(url, anonKey, {
            auth: {
              flowType: 'pkce',
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true,
              ...(deps.storage ? { storage: deps.storage } : {}),
            },
          }),
        )
        .catch((error: unknown) => {
          // Si el SDK no se pudo cargar, el próximo uso reintenta.
          clientPromise = null
          throw mapAuthError(error)
        })
    }
    return clientPromise
  }

  return {
    async getSession() {
      const client = await loadClient()
      const { data, error } = await client.auth.getSession()
      if (error) throw mapAuthError(error)
      return data.session ? toAuthSession(data.session) : null
    },

    async signInWithGoogle() {
      const client = await loadClient()
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: redirectTo() },
      })
      if (error) throw mapAuthError(error)
    },

    async sendMagicLink(email, options = {}) {
      const normalized = normalizeEmail(email)
      if (!isValidEmail(normalized)) throw new AuthError('invalid-email')
      const client = await loadClient()
      const { error } = await client.auth.signInWithOtp({
        email: normalized,
        options: {
          emailRedirectTo: redirectTo(),
          shouldCreateUser: options.createIfMissing !== false,
        },
      })
      if (error) throw mapAuthError(error)
    },

    async signOut() {
      const client = await loadClient()
      const { error } = await client.auth.signOut()
      if (error) throw mapAuthError(error)
    },

    onSessionChange(listener) {
      // Sin configuración se avisa sincrónicamente (nunca al importar el módulo).
      if (!isConfigured(readEnv())) throw new AuthError('not-configured')
      let active = true
      let unsubscribe: (() => void) | null = null
      void loadClient()
        .then((client) => {
          if (!active) return
          const { data } = client.auth.onAuthStateChange((_event, session) => {
            if (!active) return
            listener(session ? toAuthSession(session) : null)
          })
          unsubscribe = () => data.subscription.unsubscribe()
          if (!active) {
            unsubscribe()
            unsubscribe = null
          }
        })
        .catch(() => {
          // La configuración ya se validó; un fallo de carga del SDK no debe romper la
          // app ni registrar credenciales. El próximo uso lo reintenta.
        })
      return () => {
        active = false
        unsubscribe?.()
        unsubscribe = null
      }
    },
  }
}

// Instancia por defecto para la app (sin costo hasta el primer uso: no carga el SDK).
export const authRepo: AuthRepository = createSupabaseAuthRepository()
