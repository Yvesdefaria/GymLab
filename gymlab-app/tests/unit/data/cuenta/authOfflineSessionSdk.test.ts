// @vitest-environment jsdom
// Propósito: Con el SDK real de Supabase (auth-js 2.121), un arranque sin red con una sesión persistida vencida no emite null ni borra la sesión aunque el refresh falle por red; la puerta sigue en la cuenta.
// Cubre: F149.1 T1 (S2, S5) · Ejecutar: npx vitest run tests/unit/data/cuenta/authOfflineSessionSdk.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthSession } from '@/domain/auth'

const UUID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const EMAIL = 'yo@ejemplo.com'
const STORAGE_KEY = 'sb-ejemplo-auth-token'
const EXPIRED_AT = Math.floor(Date.now() / 1000) - 3600

const persistedExpired = () =>
  JSON.stringify({
    access_token: 'access-token-vencido-secreto',
    refresh_token: 'refresh-token-secreto',
    expires_at: EXPIRED_AT,
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: UUID_A, email: EMAIL, app_metadata: { provider: 'email' } },
  })

const memoryStorage = (initial: Record<string, string> = {}) => {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
    map,
  }
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubEnv('VITE_SUPABASE_URL', 'https://ejemplo.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_prueba')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
})

describe('authRepo · SDK real sin red con sesión vencida (F149.1)', () => {
  it('no emite null, conserva la sesión persistida y getSession sigue devolviendo la cuenta', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: persistedExpired() })
    vi.stubGlobal('localStorage', storage)
    const fetchSpy = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', fetchSpy)

    const { createSupabaseAuthRepository } = await import('@/data/repositories/authRepo')
    const repo = createSupabaseAuthRepository()
    const events: (AuthSession | null)[] = []
    const stop = repo.onSessionChange((session) => events.push(session))

    const current = await repo.getSession()
    expect(current).toMatchObject({ userId: UUID_A, email: EMAIL })
    expect(current?.expiresAt).toBe(new Date(EXPIRED_AT * 1000).toISOString())

    // Deja correr los reintentos del refresh del SDK (backoff acotado a 30 s).
    await vi.advanceTimersByTimeAsync(45_000)

    expect(fetchSpy).toHaveBeenCalled()
    expect(events).not.toContain(null)
    expect(storage.map.get(STORAGE_KEY)).toBe(persistedExpired())
    stop()
  }, 20_000)
})
