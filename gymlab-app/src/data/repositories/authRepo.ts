// F148.4 (S2, S6): implementación real de AuthRepository sobre Supabase EU.
// El SDK se carga recién en el primer uso (import dinámico): con el interruptor apagado
// no está en la entrada ni se descarga. Hacia afuera solo viaja AuthSession, nunca tokens.
import type { Session as SupabaseSession, SupabaseClient, SupportedStorage } from '@supabase/supabase-js'
import {
  AuthError,
  authRedirectTo,
  extractAuthCallbackCode,
  isAuthCallbackError,
  isValidEmail,
  isValidEmailCode,
  normalizeEmail,
  normalizeEmailCode,
  type AuthProvider,
  type AuthSession,
} from '@/domain/auth'
import {
  SyncPushTransportError,
  type SyncPushResponse,
  type SyncPushRow,
} from '@/domain/sync'
import type { SyncPullRow } from '@/domain/syncPull'
import type { SyncProbeRow } from '@/domain/legacyLink'
import { getLaunchUrl, isNative, onUrlOpen } from '@/platform'
import { SecureStorageError, secureSessionStorage } from '@/platform/secureStorage'
import {
  clearSessionValidated,
  recordSessionValidated,
  type RevalidatingAuthRepository,
} from '../sessionRevalidation'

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
  // Fetch opcional (pruebas de red); por defecto el del entorno.
  fetch?: typeof fetch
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

// F148.4 T5 (S10): códigos reales de @supabase/auth-js 2.121
// (dist/module/lib/error-codes.d.ts):
// - otp_expired (403): GoTrue responde «Email link is invalid or has expired» tanto
//   si el código no coincide como si venció; se muestra copy conservador.
// - validation_failed (400): código con formato inválido para /verify.
const CODE_EXPIRED_CODES = new Set(['otp_expired'])
const INVALID_CODE_CODES = new Set(['validation_failed'])

// F149.1: errores definitivos de sesión (el refresh token ya no sirve). Códigos de
// `ErrorCode` en node_modules/@supabase/auth-js/dist/module/lib/error-codes.d.ts
// (@supabase/auth-js 2.121): refresh_token_not_found, refresh_token_already_used,
// session_expired, session_not_found. `invalid_grant` no está en esa unión pero
// GoTrue/OAuth puede devolverlo como refresh inválido: también cierra la sesión.
const DEFINITIVE_SESSION_ERROR_CODES = new Set([
  'refresh_token_not_found',
  'refresh_token_already_used',
  'session_expired',
  'session_not_found',
  'invalid_grant',
])

const isDefinitiveSessionError = (error: unknown): boolean =>
  DEFINITIVE_SESSION_ERROR_CODES.has(codeOf(error))

// F149.2: sin sesión en almacenamiento, getUser devuelve AuthSessionMissingError (2.121).
const isMissingSessionError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { name?: unknown }).name === 'AuthSessionMissingError'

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

// Mapeo específico de verifyOtp: reutiliza rate-limit/invalid-email/network/server y
// agrega los dos errores del código de 6 dígitos.
export const mapVerifyCodeError = (error: unknown): AuthError => {
  if (error instanceof AuthError) return error
  const code = codeOf(error)
  const status = statusOf(error)
  if (RATE_LIMIT_CODES.has(code) || status === 429) return new AuthError('rate-limit')
  if (INVALID_EMAIL_CODES.has(code)) return new AuthError('invalid-email')
  if (CODE_EXPIRED_CODES.has(code)) return new AuthError('code-expired')
  if (INVALID_CODE_CODES.has(code) || status === 400 || status === 401 || status === 403) {
    return new AuthError('invalid-code')
  }
  return mapAuthError(error)
}

// El fallo del almacenamiento seguro conserva su error tipado; el resto se mapea.
const asAuthError = (error: unknown): AuthError | SecureStorageError =>
  error instanceof SecureStorageError ? error : mapAuthError(error)

const methodOf = (session: SupabaseSession): AuthProvider => {
  const metadata = session.user.app_metadata as { provider?: unknown } | undefined
  return metadata?.provider === 'google' ? 'google' : 'email'
}

// F148.4 T5 (L11): en web el SDK canjea el ?code= al inicializar (detectSessionInUrl)
// y borra el parámetro si sale bien; si sigue en la URL, el canje falló. También
// llega con error_code cuando el proveedor rechaza el enlace.
const WEB_CALLBACK_PARAMS = ['code', 'error', 'error_code'] as const

const hasWebAuthCallback = (): boolean => {
  if (isNative()) return false
  try {
    const params = new URLSearchParams(window.location.search)
    return WEB_CALLBACK_PARAMS.some((name) => params.has(name))
  } catch {
    return false
  }
}

const clearWebAuthCallback = (): void => {
  try {
    const url = new URL(window.location.href)
    for (const name of [...WEB_CALLBACK_PARAMS, 'error_description']) url.searchParams.delete(name)
    window.history.replaceState(window.history.state, '', url.toString())
  } catch {
    // Sin acceso a history: el aviso ya se mostró y nunca se registra la URL.
  }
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

// F149.1 (S2, S5): la sesión persistida es la fuente de verdad para saber si hay
// sesión local sin red. El SDK guarda la sesión en `sb-<ref>-auth-token`; en web en
// localStorage y en nativo en el almacenamiento seguro inyectado.
const persistedStorageKey = (url: string | undefined): string => {
  if (!url?.trim()) return ''
  try {
    return `sb-${new URL(url.trim()).hostname.split('.')[0]}-auth-token`
  } catch {
    return ''
  }
}

const defaultWebSessionStorage = (): SupportedStorage | undefined => {
  try {
    if (typeof globalThis.localStorage === 'undefined') return undefined
    const ls = globalThis.localStorage
    return {
      getItem: (key) => {
        try {
          return ls.getItem(key)
        } catch {
          return null
        }
      },
      setItem: (key, value) => {
        try {
          ls.setItem(key, value)
        } catch {
          // Storage bloqueado: el SDK mantiene su propio manejo.
        }
      },
      removeItem: (key) => {
        try {
          ls.removeItem(key)
        } catch {
          // Storage bloqueado.
        }
      },
    }
  } catch {
    return undefined
  }
}

interface PersistedAuthSession {
  expires_at?: unknown
  expires_in?: unknown
  user?: {
    id?: unknown
    email?: unknown
    app_metadata?: { provider?: unknown } | null
  } | null
}

// Solo se expone AuthSession (nunca tokens). Cualquier forma rara cuenta como ausente.
const parsePersistedAuthSession = (raw: string): AuthSession | null => {
  try {
    const value = JSON.parse(raw) as PersistedAuthSession
    const userId = value?.user?.id
    if (typeof userId !== 'string' || userId.length === 0) return null
    const expiresAtSeconds =
      typeof value.expires_at === 'number' && Number.isFinite(value.expires_at)
        ? value.expires_at
        : Math.floor(Date.now() / 1000) +
          (typeof value.expires_in === 'number' && Number.isFinite(value.expires_in)
            ? value.expires_in
            : 0)
    const provider = value.user?.app_metadata?.provider
    return {
      userId,
      email: typeof value.user?.email === 'string' ? value.user.email : null,
      expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
      method: provider === 'google' ? 'google' : 'email',
    }
  } catch {
    return null
  }
}

const readPersistedAuthSession = async (
  url: string | undefined,
  storage: SupportedStorage | undefined,
): Promise<AuthSession | null> => {
  const key = persistedStorageKey(url)
  if (!key) return null
  const effective = storage ?? defaultWebSessionStorage()
  if (!effective) return null
  const raw = await effective.getItem(key)
  if (typeof raw !== 'string' || raw.length === 0) return null
  return parsePersistedAuthSession(raw)
}

// Solo la usa un cierre de sesión explícito (SIGNED_OUT / signOut) o un error
// definitivo; un fallo de lectura/escritura del storage no debe romper la app.
const clearPersistedAuthSession = async (
  url: string | undefined,
  storage: SupportedStorage | undefined,
): Promise<void> => {
  const key = persistedStorageKey(url)
  if (!key) return
  const effective = storage ?? defaultWebSessionStorage()
  if (!effective) return
  try {
    await effective.removeItem(key)
  } catch {
    // Sin storage disponible: el SDK ya removió su copia o no hay nada que limpiar.
  }
}


// Traduce errores del RPC sync_push a codigos propios: nunca sale el mensaje crudo,
// ni tokens, ni payloads hacia afuera. El estado HTTP del RPC manda (D3): 5xx/429
// reintento, 413 partir el lote, 401/403 needs_reauth, sin respuesta red.
export const mapSyncError = (error: unknown, httpStatus?: number): SyncPushTransportError => {
  if (error instanceof SyncPushTransportError) return error
  const offlineOfNavigator = (): boolean =>
    typeof navigator !== 'undefined' && navigator.onLine === false
  if (error instanceof AuthError) {
    if (error.code === 'network') {
      const offline = offlineOfNavigator()
      return new SyncPushTransportError(offline ? 'offline' : 'network', offline ? 'offline' : 'network')
    }
    if (error.code === 'not-configured') {
      return new SyncPushTransportError('server', 'not_configured')
    }
    return new SyncPushTransportError('server', 'auth_error')
  }
  const status = httpStatus ?? statusOf(error)
  const code = codeOf(error)
  const message = messageOf(error).toLowerCase()
  const name =
    typeof error === 'object' && error !== null
      ? String((error as { name?: unknown }).name ?? '')
      : ''
  if (status === 401 || status === 403) {
    return new SyncPushTransportError('unauthorized', 'unauthorized')
  }
  if (status === 413) return new SyncPushTransportError('too_large', 'batch_too_large')
  if (status === 429) return new SyncPushTransportError('server', 'rate_limit')
  if (status === 0) {
    const offline = offlineOfNavigator()
    return new SyncPushTransportError(offline ? 'offline' : 'network', offline ? 'offline' : 'network')
  }
  if (code === '28000' || code === '42501') {
    return new SyncPushTransportError('unauthorized', 'unauthorized')
  }
  if (code === '54000' || /quota_exceeded/.test(message)) {
    return new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
  }
  if (/batch_too_large/.test(message)) {
    return new SyncPushTransportError('too_large', 'batch_too_large')
  }
  if (/invalid_batch/.test(message)) {
    return new SyncPushTransportError('invalid_batch', 'invalid_batch')
  }
  if (status !== undefined && status >= 500) {
    return new SyncPushTransportError('server', 'http_' + String(status))
  }
  if (
    /refresh_token_not_found|refresh_token_already_used|session_expired|session_not_found|invalid_grant/.test(code) ||
    /jwt|token|unauthorized|not authenticated|permission denied|refresh/.test(message)
  ) {
    return new SyncPushTransportError('unauthorized', 'unauthorized')
  }
  if (status === undefined) {
    if (name === 'TypeError' || name === 'AuthRetryableFetchError' || name === 'AbortError') {
      const offline = offlineOfNavigator()
      return new SyncPushTransportError(offline ? 'offline' : 'network', offline ? 'offline' : 'network')
    }
    if (/offline/.test(message)) return new SyncPushTransportError('offline', 'offline')
    if (/network|failed to fetch/.test(message)) {
      return new SyncPushTransportError('network', 'network')
    }
    return new SyncPushTransportError('server', 'transport_error')
  }
  if (status >= 400) return new SyncPushTransportError('server', 'http_' + String(status))
  return new SyncPushTransportError('server', 'transport_error')
}

// F150 U4: el repositorio real suma la subida por RPC reutilizando su cliente/sesión.
export interface SupabaseAuthRepository extends RevalidatingAuthRepository {
  pushSyncRows: (rows: SyncPushRow[], expectedUserId?: string) => Promise<SyncPushResponse>
  pullSyncRows: (
    cursors: Record<string, number>,
    limit: number,
    expectedUserId?: string,
  ) => Promise<SyncPullRow[]>
  // F150 U7: sonda de la cuenta por RLS select sobre sync_records (sin SQL nuevo).
  probeSyncRows: (expectedUserId?: string) => Promise<SyncProbeRow[]>
}

export const createSupabaseAuthRepository = (deps: AuthRepoDeps = {}): SupabaseAuthRepository => {
  const readEnv = deps.readEnv ?? readViteEnv
  const redirectTo = deps.redirectTo ?? defaultRedirectTo
  let clientPromise: Promise<SupabaseClient> | null = null
  let callbackAttached = false
  const handledCodes = new Set<string>()
  const handledErrorUrls = new Set<string>()
  const linkErrorListeners = new Set<() => void>()

  const notifyLinkError = (): void => {
    for (const listener of linkErrorListeners) listener()
  }

  // F149.2: la ventana de 30 días solo se marca con la confirmación del servidor.
  let lastKnownUserId: string | null = null
  const rememberUser = (userId: string | null | undefined): void => {
    if (typeof userId === 'string' && userId.length > 0) lastKnownUserId = userId.toLowerCase()
  }
  const recordValidation = (userId: string | null | undefined): string | null =>
    typeof userId === 'string' && userId.length > 0 ? recordSessionValidated(userId) : null

  // Limpia la sesión persistida y la marca de esa cuenta (cierre propio, SIGNED_OUT o
  // error definitivo). Un fallo de red nunca pasa por acá.
  const clearPersistedAndValidation = async (
    url: string | undefined,
    storage: SupportedStorage | undefined,
  ): Promise<void> => {
    const persisted = await readPersistedAuthSession(url, storage)
    const accountId = persisted?.userId ?? lastKnownUserId
    await clearPersistedAuthSession(url, storage)
    if (accountId) clearSessionValidated(accountId)
    lastKnownUserId = null
  }

  // S8 (PKCE): el code del enlace se canjea una sola vez por código; URLs ajenas se
  // ignoran y nunca se registra la URL ni el código. Si el canje falla, se avisa a la
  // UI (L11) sin exponer detalles.
  const handleCallbackUrl = (client: SupabaseClient, url?: string | null): void => {
    const code = extractAuthCallbackCode(url)
    if (code) {
      if (handledCodes.has(code)) return
      handledCodes.add(code)
      void Promise.resolve(client.auth.exchangeCodeForSession(code))
        .then((result) => {
          const typed = result as
            | { data?: { session?: SupabaseSession | null }; error?: unknown }
            | undefined
          if (typed?.error) {
            notifyLinkError()
            return
          }
          const session = typed?.data?.session
          if (session) {
            rememberUser(session.user.id)
            // Canje online del enlace: confirma la sesión y renueva la ventana.
            recordValidation(session.user.id)
          }
        })
        .catch(() => notifyLinkError())
      return
    }
    if (isAuthCallbackError(url) && url && !handledErrorUrls.has(url)) {
      handledErrorUrls.add(url)
      notifyLinkError()
    }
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
            ...(deps.fetch ? { global: { fetch: deps.fetch } } : {}),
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
      const env = readEnv()
      const client = await loadClient()
      const storage = resolveStorage(deps.storage)
      const pendingWebCallback = hasWebAuthCallback()
      // F149.1: sin callback pendiente, la sesión persistida basta para saber que hay
      // sesión local; no se espera al SDK ni a un refresh que sin red puede tardar o
      // fallar (y el SDK no debe borrar la sesión por un error de red).
      if (!pendingWebCallback) {
        const persisted = await readPersistedAuthSession(env.url, storage)
        if (persisted) {
          rememberUser(persisted.userId)
          return persisted
        }
      }
      let linkNotified = false
      const failPendingWebLink = (): void => {
        if (!pendingWebCallback || linkNotified || !hasWebAuthCallback()) return
        linkNotified = true
        clearWebAuthCallback()
        notifyLinkError()
      }
      try {
        const { data, error } = await client.auth.getSession()
        failPendingWebLink()
        if (error) {
          // Un refresh token revocado/inválido es definitivo: cierra y limpia.
          if (isDefinitiveSessionError(error)) {
            await clearPersistedAndValidation(env.url, storage)
            return null
          }
          const mapped = mapAuthError(error)
          if (mapped.code === 'network') {
            const persisted = await readPersistedAuthSession(env.url, storage)
            if (persisted) {
              rememberUser(persisted.userId)
              return persisted
            }
          }
          throw mapped
        }
        if (!data.session) return null
        rememberUser(data.session.user.id)
        // Solo el canje pendiente del enlace (?code=) es una confirmación online; la
        // lectura de la sesión persistida nunca marca la ventana.
        if (pendingWebCallback) recordValidation(data.session.user.id)
        return toAuthSession(data.session)
      } catch (error) {
        failPendingWebLink()
        if (isDefinitiveSessionError(error)) {
          await clearPersistedAndValidation(env.url, storage)
          return null
        }
        const mapped = asAuthError(error)
        if (mapped instanceof AuthError && mapped.code === 'network') {
          const persisted = await readPersistedAuthSession(env.url, storage)
          if (persisted) {
            rememberUser(persisted.userId)
            return persisted
          }
        }
        throw mapped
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

    async verifyEmailCode(email, code) {
      const normalized = normalizeEmail(email)
      if (!isValidEmail(normalized)) throw new AuthError('invalid-email')
      const token = normalizeEmailCode(code)
      if (!isValidEmailCode(token)) throw new AuthError('invalid-code')
      const client = await loadClient()
      try {
        const { data, error } = await client.auth.verifyOtp({
          email: normalized,
          token,
          type: 'email',
        })
        if (error) throw mapVerifyCodeError(error)
        if (!data?.session) throw new AuthError('unknown')
        rememberUser(data.session.user.id)
        // El código de 6 dígitos lo confirma el servidor: la ventana arranca acá.
        recordValidation(data.session.user.id)
        return toAuthSession(data.session)
      } catch (error) {
        throw asAuthError(error)
      }
    },

    async signOut() {
      const env = readEnv()
      const client = await loadClient()
      try {
        const { error } = await client.auth.signOut()
        if (error) throw mapAuthError(error)
        // Cierre de sesión propio: nunca debe quedar una sesión persistida viva ni la
        // marca de validación de esa cuenta.
        const storage = resolveStorage(deps.storage)
        const persisted = await readPersistedAuthSession(env.url, storage)
        const accountId = persisted?.userId ?? lastKnownUserId
        await clearPersistedAuthSession(env.url, storage)
        if (accountId) clearSessionValidated(accountId)
        lastKnownUserId = null
      } catch (error) {
        throw asAuthError(error)
      }
    },

    // F149.2: revalida online con una vuelta real al servidor (getUser). Solo el éxito
    // marca la ventana; el fallo de red o del servidor conserva la sesión; un error
    // definitivo de sesión la cierra y limpia.
    async revalidateSession() {
      const env = readEnv()
      const client = await loadClient()
      const storage = resolveStorage(deps.storage)
      // Se recuerda la cuenta persistida ANTES de hablar con el servidor: el SDK puede
      // borrar su copia en un error definitivo y la marca igual debe limpiarse.
      const persistedBefore = await readPersistedAuthSession(env.url, storage)
      rememberUser(persistedBefore?.userId)
      try {
        const { data, error } = await client.auth.getUser()
        if (error) {
          if (isDefinitiveSessionError(error) || isMissingSessionError(error)) {
            await clearPersistedAndValidation(env.url, storage)
            return { status: 'signed-out' }
          }
          throw mapAuthError(error)
        }
        const userId = data?.user?.id
        if (typeof userId !== 'string' || userId.length === 0) throw new AuthError('unknown')
        if (persistedBefore && persistedBefore.userId.toLowerCase() !== userId.toLowerCase()) {
          // La confirmación no corresponde a la cuenta persistida: no se toca la ventana.
          throw new AuthError('unknown')
        }
        rememberUser(userId)
        const validatedAt = recordValidation(userId)
        if (validatedAt === null) throw new AuthError('unknown')
        return { status: 'validated', validatedAt }
      } catch (error) {
        if (error instanceof AuthError) throw error
        if (isDefinitiveSessionError(error) || isMissingSessionError(error)) {
          await clearPersistedAndValidation(env.url, storage)
          return { status: 'signed-out' }
        }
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
          const { data } = client.auth.onAuthStateChange(async (event, session) => {
            if (!active) return
            if (session) {
              rememberUser(session.user.id)
              // F149.2: solo un refresh confirmado por el servidor renueva la ventana.
              // INITIAL_SESSION (sesión leída del storage) no cuenta como validación.
              if (event === 'TOKEN_REFRESHED') recordValidation(session.user.id)
              listener(toAuthSession(session))
              return
            }
            const env = readEnv()
            const storage = resolveStorage(deps.storage)
            if (event === 'SIGNED_OUT') {
              void clearPersistedAndValidation(env.url, storage)
              if (active) listener(null)
              return
            }
            // F149.1: con sesión vencida, el SDK puede emitir INITIAL_SESSION null
            // cuando el refresh falla por red. Si la sesión persistida sigue en
            // almacenamiento (o no se puede leer), NO es un cierre de sesión: se
            // conserva la cuenta hasta que 149.2 evalúe el vencimiento de 30 días.
            try {
              const persisted = await readPersistedAuthSession(env.url, storage)
              if (persisted) rememberUser(persisted.userId)
              if (active && !persisted) listener(null)
            } catch {
              // Lectura fallida (p. ej. almacenamiento seguro caído): no cerrar sesión.
            }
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

    onLinkError(listener) {
      linkErrorListeners.add(listener)
      return () => {
        linkErrorListeners.delete(listener)
      }
    },

    async pushSyncRows(rows: SyncPushRow[], expectedUserId?: string): Promise<SyncPushResponse> {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new SyncPushTransportError('offline', 'offline')
      }
      let client: SupabaseClient
      try {
        client = await loadClient()
      } catch (error) {
        const mapped = mapSyncError(error)
        if (mapped.code === 'not_configured') {
          throw new SyncPushTransportError('server', 'not_configured')
        }
        throw mapped
      }
      let session: SupabaseSession | null = null
      try {
        const result = await client.auth.getSession()
        if (result.error) throw mapSyncError(result.error)
        session = result.data.session
      } catch (error) {
        throw mapSyncError(error)
      }
      if (!session?.access_token || !session.user?.id) {
        throw new SyncPushTransportError('unauthorized', 'unauthorized')
      }
      if (
        expectedUserId &&
        session.user.id.toLowerCase() !== expectedUserId.toLowerCase()
      ) {
        throw new SyncPushTransportError('unauthorized', 'session_mismatch')
      }
      try {
        const { data, error, status } = await client.rpc('sync_push', { p_rows: rows })
        if (error) throw mapSyncError(error, typeof status === 'number' ? status : undefined)
        if (
          !data ||
          typeof data !== 'object' ||
          !Array.isArray((data as { results?: unknown }).results)
        ) {
          throw new SyncPushTransportError('server', 'invalid_response')
        }
        return data as SyncPushResponse
      } catch (error) {
        throw mapSyncError(error)
      }
    },

    async pullSyncRows(
      cursors: Record<string, number>,
      limit: number,
      expectedUserId?: string,
    ): Promise<SyncPullRow[]> {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new SyncPushTransportError('offline', 'offline')
      }
      let client: SupabaseClient
      try {
        client = await loadClient()
      } catch (error) {
        const mapped = mapSyncError(error)
        if (mapped.code === 'not_configured') {
          throw new SyncPushTransportError('server', 'not_configured')
        }
        throw mapped
      }
      let session: SupabaseSession | null = null
      try {
        const result = await client.auth.getSession()
        if (result.error) throw mapSyncError(result.error)
        session = result.data.session
      } catch (error) {
        throw mapSyncError(error)
      }
      if (!session?.access_token || !session.user?.id) {
        throw new SyncPushTransportError('unauthorized', 'unauthorized')
      }
      if (
        expectedUserId &&
        session.user.id.toLowerCase() !== expectedUserId.toLowerCase()
      ) {
        throw new SyncPushTransportError('unauthorized', 'session_mismatch')
      }
      try {
        const { data, error, status } = await client.rpc('sync_pull', {
          p_cursors: cursors,
          p_limit: limit,
        })
        if (error) throw mapSyncError(error, typeof status === 'number' ? status : undefined)
        if (!Array.isArray(data)) {
          throw new SyncPushTransportError('server', 'invalid_response')
        }
        return data as SyncPullRow[]
      } catch (error) {
        throw mapSyncError(error)
      }
    },

    async probeSyncRows(expectedUserId?: string): Promise<SyncProbeRow[]> {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new SyncPushTransportError('offline', 'offline')
      }
      let client: SupabaseClient
      try {
        client = await loadClient()
      } catch (error) {
        const mapped = mapSyncError(error)
        if (mapped.code === 'not_configured') {
          throw new SyncPushTransportError('server', 'not_configured')
        }
        throw mapped
      }
      let session: SupabaseSession | null = null
      try {
        const result = await client.auth.getSession()
        if (result.error) throw mapSyncError(result.error)
        session = result.data.session
      } catch (error) {
        throw mapSyncError(error)
      }
      if (!session?.access_token || !session.user?.id) {
        throw new SyncPushTransportError('unauthorized', 'unauthorized')
      }
      if (expectedUserId && session.user.id.toLowerCase() !== expectedUserId.toLowerCase()) {
        throw new SyncPushTransportError('unauthorized', 'session_mismatch')
      }
      const PAGE = 1000
      const rows: SyncProbeRow[] = []
      try {
        for (let from = 0; from < 200_000; from += PAGE) {
          const { data, error, status } = await client
            .from('sync_records')
            .select('table_name,deleted')
            .order('table_name', { ascending: true })
            .order('record_key', { ascending: true })
            .range(from, from + PAGE - 1)
          if (error) throw mapSyncError(error, typeof status === 'number' ? status : undefined)
          if (!Array.isArray(data)) {
            throw new SyncPushTransportError('server', 'invalid_response')
          }
          for (const raw of data as Array<{ table_name?: unknown; deleted?: unknown }>) {
            if (typeof raw.table_name !== 'string' || raw.table_name === '') continue
            rows.push({ tableName: raw.table_name, deleted: raw.deleted === true })
          }
          if (data.length < PAGE) break
        }
        return rows
      } catch (error) {
        throw mapSyncError(error)
      }
    },
  }
}

// Instancia por defecto para la app (sin costo hasta el primer uso: no carga el SDK).
export const authRepo: SupabaseAuthRepository = createSupabaseAuthRepository()
