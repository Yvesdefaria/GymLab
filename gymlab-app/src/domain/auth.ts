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
}

export type AuthErrorCode = 'network' | 'cancelled' | 'invalid-email' | 'server' | 'not-configured' | 'unknown'

const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  network: 'Sin conexión',
  cancelled: 'Inicio de sesión cancelado',
  'invalid-email': 'Correo inválido',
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

export const normalizeEmail = (email: string): string => email.trim().toLowerCase()

// Validación deliberadamente simple: un @, algo antes, un dominio con punto, sin espacios.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const isValidEmail = (email: string): boolean => EMAIL_RE.test(normalizeEmail(email))
