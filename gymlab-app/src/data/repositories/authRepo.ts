// F148.4 (S2, S6): implementación real de AuthRepository sobre Supabase EU.
// El SDK se carga recién en el primer uso (import dinámico): con el interruptor apagado
// no está en la entrada ni se descarga. Hacia afuera solo viaja AuthSession, nunca tokens.
import type { Session as SupabaseSession, SupabaseClient, SupportedStorage } from '@supabase/supabase-js'
import {
  AuthError,
  authRedirectTo,
  extractAuthCallbackCode,
  isValidEmail,
  normalizeEmail,
  type AuthProvider,
  type AuthSession,
} from '@/domain/auth'
import { getLaunchUrl, isNative, onUrlOpen } from '@/platform'
import { SecureStorageError, secureSessionStorage } from '@/platform/secureStorage'
import type { AuthRepository } from './types'

export interface AuthRepoEnv {
  url?: string
  anonKey?: string
}

export interface AuthRepoDeps {
  // Almacenamiento de la sesión del SDK. En web se usa el default (localStorage);
  // en nativo se inyecta el almacenamiento seguro (T3, platform/secureStorage).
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

const defaultRedirectTo = (): string => authRedirectTo(isNative(), window.location.origin)

// F148.4 T3: en nativo la sesión (incluido el refresh token) vive en el almacenamiento
// seguro; si falla se propaga SecureStorageError y nunca se cae a localStorage/IndexedDB.
const resolveStorage = (injected?: SupportedStorage): SupportedStorage | undefined =>
  injected ?? secureSessionStorage() ?? undefined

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

const codeOf = (error: unknown): string => {
  if (typeof error !== 'object' || error === null) return ''
  const e = error as { code?: unknown; error_code?: unknown }
  if (typeof e.code === 'string') return e.code
  return typeof e.error_code === 'string' ? e.error_code : ''
}

const messageOf = (error: unknown): string => {
  if (typeof error !== 'object' || error === null) return ''
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' ? message : ''
}

const RATE_LIMIT_CODES = new Set([
  'over_email_send_rate_limit',
  'over_request_rate_limit',
  'over_sms_send_rate_limit',
])
const INVALID_EMAIL_CODES = new Set(['email_address_invalid'])
// Con shouldCreateUser:false, GoTrue avisa que el correo no tiene cuenta con
// user_not_found u otp_disabled («Signups not allowed for otp»). `signup_disabled`
// (registro cerrado en todo el proyecto) NO es «cuenta nueva»: va como error genérico.
const UNKNOWN_USER_CODES = new Set(['user_not_found', 'otp_disabled'])
const UNKNOWN_USER_MESSAGE = /user not found|signups? not allowed for otp/i

// Traduce errores del SDK a códigos propios sin arrastrar mensajes crudos (podrían
// incluir correo u otros datos) hacia afuera.
export const mapAuthError = (error: unknown): AuthError => {
  if (error instanceof AuthError) return error
  const code = codeOf(error)
  const status = statusOf(error)
  if (RATE_LIMIT_CODES.has(code) || status === 429) return new AuthError('rate-limit')
  if (INVALID_EMAIL_CODES.has(code)) return new AuthError('invalid-email')
  if (UNKNOWN_USER_CODES.has(code) || UNKNOWN_USER_MESSAGE.test(messageOf(error))) {
    return new AuthError('user-not-found')
  }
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

// El fallo del almacenamiento seguro conserva su error tipado; el resto se mapea.
const asAuthError = (error: unknown): AuthError | SecureStorageError =>
  error instanceof SecureStorageError ? error : mapAuthError(error)

const methodOf = (session: SupabaseSession): AuthProvider => {
  const metadata = session.user.app_metadata as { provider?: unknown } | undefined
  return metadata?.provider === 'google' ? 'google' : 'email'
}

// Única conversión hacia afuera: solo id, correo, vencimiento y método (sin tokens).
const toAuthSession = (session: SupabaseSession): AuthSession => {
  const expiresAt =
    session.expires_at ?? Math.floor(Date.now() / 1000) + (session.expires_in ?? 0)
  return {
    userId: session.user.id,
    email: session.user.email ?? null,
    expiresAt: new Date(expiresAt * 1000).toISOString(),
    method: methodOf(session),
  }
}

export const createSupabaseAuthRepository = (deps: AuthRepoDeps = {}): AuthRepository => {
  const readEnv = deps.readEnv ?? readViteEnv
  const redirectTo = deps.redirectTo ?? defaultRedirectTo
  let clientPromise: Promise<SupabaseClient> | null = null
  let callbackAttached = false
  const handledCodes = new Set<string>()

  // S8 (PKCE): el code del enlace se canjea una sola vez por código; URLs ajenas se
  // ignoran y nunca se registra la URL ni el código.
  const handleCallbackUrl = (client: SupabaseClient, url?: string | null): void => {
    const code = extractAuthCallbackCode(url)
    if (!code || handledCodes.has(code)) return
    handledCodes.add(code)
    void Promise.resolve(client.auth.exchangeCodeForSession(code)).catch(() => undefined)
  }

  const attachNativeCallback = (client: SupabaseClient): void => {
    if (callbackAttached || !isNative()) return
    callbackAttached = true
    // Arranque en frío desde el enlace: la URL llega como launch URL.
    void getLaunchUrl()
      .then((result) => handleCallbackUrl(client, result?.url))
      .catch(() => undefined)
    // App ya corriendo (singleTask): onNewIntent → appUrlOpen.
    void onUrlOpen((event) => handleCallbackUrl(client, event.url)).catch(() => undefined)
  }

  const loadClient = (): Promise<SupabaseClient> => {
    const env = readEnv()
    if (!isConfigured(env)) return Promise.reject(new AuthError('not-configured'))
    if (!clientPromise) {
      const url = env.url!.trim()
      const anonKey = env.anonKey!.trim()
      const storage = resolveStorage(deps.storage)
      clientPromise = import('@supabase/supabase-js')
        .then(({ createClient }) => {
          const client = createClient(url, anonKey, {
            auth: {
              flowType: 'pkce',
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true,
              ...(storage ? { storage } : {}),
            },
          })
          attachNativeCallback(client)
          return client
        })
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
      try {
        const { data, error } = await client.auth.getSession()
        if (error) throw mapAuthError(error)
        return data.session ? toAuthSession(data.session) : null
      } catch (error) {
        throw asAuthError(error)
      }
    },

    async signInWithGoogle() {
      const client = await loadClient()
      try {
        const { error } = await client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: redirectTo() },
        })
        if (error) throw mapAuthError(error)
      } catch (error) {
        throw asAuthError(error)
      }
    },

    async sendMagicLink(email, options = {}) {
      const normalized = normalizeEmail(email)
      if (!isValidEmail(normalized)) throw new AuthError('invalid-email')
      const client = await loadClient()
      try {
        const { error } = await client.auth.signInWithOtp({
          email: normalized,
          options: {
            emailRedirectTo: redirectTo(),
            shouldCreateUser: options.createIfMissing !== false,
          },
        })
        if (error) throw mapAuthError(error)
      } catch (error) {
        throw asAuthError(error)
      }
    },

    async signOut() {
      const client = await loadClient()
      try {
        const { error } = await client.auth.signOut()
        if (error) throw mapAuthError(error)
      } catch (error) {
        throw asAuthError(error)
      }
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
