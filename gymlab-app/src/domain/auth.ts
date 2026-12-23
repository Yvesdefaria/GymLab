// F148.4: tipos y reglas puras de autenticación. La app nunca habla con el proveedor
// (Supabase) directo: lo hace a través de AuthRepository (data/repositories/types.ts).

// Métodos de inicio de sesión en Android (decisión Q9): Google y enlace por correo.
// «Iniciar sesión con Apple» se suma con iOS (regla 4.8 de Apple).
export type AuthProvider = 'google' | 'email'

export interface AuthSession {
  // Id del usuario en el proveedor (UUID): decide la base local (C1, accountDb).
  userId: string
  email: string | null
  // Vencimiento del acceso actual (ISO). Los tokens nunca salen del repositorio.
  expiresAt: string
  // Método con el que se inició sesión (S3: «Más» muestra correo y método).
  method: AuthProvider
}

export type AuthErrorCode =
  | 'network'
  | 'cancelled'
  | 'invalid-email'
  | 'rate-limit'
  | 'user-not-found'
  | 'server'
  | 'not-configured'
  | 'unknown'

const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  network: 'Sin conexión',
  cancelled: 'Inicio de sesión cancelado',
  'invalid-email': 'Correo inválido',
  'rate-limit': 'Demasiados intentos',
  'user-not-found': 'La cuenta no existe',
  server: 'Error del servidor de cuentas',
  'not-configured': 'Las cuentas no están configuradas en esta compilación',
  unknown: 'No se pudo completar el inicio de sesión',
}

// Error tipado de autenticación: el mensaje es genérico a propósito para que nunca
// incluya tokens, correos ni detalles crudos del proveedor.
export class AuthError extends Error {
  readonly code: AuthErrorCode

  constructor(code: AuthErrorCode) {
    super(AUTH_ERROR_MESSAGES[code])
    this.name = 'AuthError'
    this.code = code
  }
}

export interface SendMagicLinkOptions {
  // false evita crear una cuenta nueva (S3: T2 avisa antes de seguir).
  createIfMissing?: boolean
}

// F148.4 T2: espera mínima entre envíos del enlace para respetar el rate limit de
// Supabase (por defecto 1 correo cada 60 s).
export const MAGIC_LINK_COOLDOWN_SECONDS = 60

export const normalizeEmail = (email: string): string => email.trim().toLowerCase()

// F148.4 T3 (S8): en nativo el enlace por correo vuelve por el esquema propio
// (registrado en AndroidManifest); en web, por la raíz del origen.
export const NATIVE_AUTH_CALLBACK_URL = 'com.gymlab.app://auth-callback'

const AUTH_CALLBACK_PROTOCOL = 'com.gymlab.app:'
const AUTH_CALLBACK_HOST = 'auth-callback'

export const authRedirectTo = (native: boolean, webOrigin: string): string =>
  native ? NATIVE_AUTH_CALLBACK_URL : `${webOrigin}/`

// Extrae el `code` PKCE solo del callback propio (host exacto `auth-callback` o la
// forma canónica con host vacío). Cualquier otra URL se ignora sin tocarla.
export const extractAuthCallbackCode = (url: string | null | undefined): string | null => {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== AUTH_CALLBACK_PROTOCOL) return null
    const host = parsed.host.toLowerCase()
    const path = parsed.pathname.toLowerCase().replace(/\/$/, '')
    const isCallback =
      host === AUTH_CALLBACK_HOST || (host === '' && path === `/${AUTH_CALLBACK_HOST}`)
    if (!isCallback) return null
    const code = parsed.searchParams.get('code')
    return code ? code : null
  } catch {
    return null
  }
}

// Validación deliberadamente simple: un @, algo antes, un dominio con punto, sin espacios.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const isValidEmail = (email: string): boolean => EMAIL_RE.test(normalizeEmail(email))
