// Fake de AuthRepository para tests de la UI/hook de cuentas (F148.4 T2): sin Supabase.
import { vi } from 'vitest'
import type { RevalidatingAuthRepository } from '@/data/sessionRevalidation'
import type { AuthSession } from '@/domain/auth'

export const makeFakeAuthRepo = (overrides: Partial<RevalidatingAuthRepository> = {}) => {
  const listeners = new Set<(session: AuthSession | null) => void>()
  const linkErrorListeners = new Set<() => void>()
  const repo: RevalidatingAuthRepository = {
    getSession: vi.fn(async () => null),
    signInWithGoogle: vi.fn(async () => {}),
    sendMagicLink: vi.fn(async () => {}),
    verifyEmailCode: vi.fn(async () => SESSION_A),
    signOut: vi.fn(async () => {}),
    revalidateSession: vi.fn(async () => ({
      status: 'validated' as const,
      validatedAt: new Date().toISOString(),
    })),
    onSessionChange: vi.fn((listener: (session: AuthSession | null) => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }),
    onLinkError: vi.fn((listener: () => void) => {
      linkErrorListeners.add(listener)
      return () => {
        linkErrorListeners.delete(listener)
      }
    }),
    ...overrides,
  }
  const emit = (session: AuthSession | null): void => {
    for (const listener of listeners) listener(session)
  }
  const emitLinkError = (): void => {
    for (const listener of linkErrorListeners) listener()
  }
  return { repo, emit, emitLinkError, listeners, linkErrorListeners }
}

export const SESSION_A: AuthSession = {
  userId: '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d',
  email: 'yo@ejemplo.com',
  expiresAt: '2030-01-01T00:00:00.000Z',
  method: 'email',
}
