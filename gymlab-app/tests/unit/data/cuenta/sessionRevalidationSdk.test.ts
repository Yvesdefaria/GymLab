// @vitest-environment jsdom
// Propósito: Revalidación de la sesión con el SDK real de Supabase: sin red o con 500 la sesión y la marca de validación se conservan; un 403 session_not_found cierra la sesión y borra la marca; un 200 valida y reinicia la ventana de 30 días.
// Cubre: F149.2 T2 (S6) · Ejecutar: npx vitest run tests/unit/data/cuenta/sessionRevalidationSdk.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sessionValidatedStorageKey } from '@/data/sessionRevalidation'

const UUID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const EMAIL = 'yo@ejemplo.com'
const STORAGE_KEY = 'sb-ejemplo-auth-token'
const VALIDATED_KEY = sessionValidatedStorageKey(UUID_A)
const DAY = 86_400_000

const memoryStorage = () => {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  }
}

const persisted = (expiresOffsetSec: number) =>
  JSON.stringify({
    access_token: 'access-token-secreto',
    refresh_token: 'refresh-token-secreto',
    expires_at: Math.floor(Date.now() / 1000) + expiresOffsetSec,
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: UUID_A, email: EMAIL, app_metadata: { provider: 'email' } },
  })

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

let storage: ReturnType<typeof memoryStorage>

const loadRepo = async () => {
  vi.resetModules()
  vi.stubEnv('VITE_SUPABASE_URL', 'https://ejemplo.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_prueba')
  vi.stubGlobal('localStorage', storage)
  window.history.replaceState({}, '', '/')
  const { createSupabaseAuthRepository } = await import('@/data/repositories/authRepo')
  return createSupabaseAuthRepository()
}

beforeEach(() => {
  storage = memoryStorage()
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

describe('authRepo con SDK real · revalidación online', () => {
  it.each([
    ['token vigente', 3600],
    ['token vencido', -3600],
  ])('sin red con %s conserva la sesión persistida y la marca', async (_label, offset) => {
    vi.useFakeTimers()
    storage.map.set(STORAGE_KEY, persisted(offset))
    const oldMark = new Date(Date.now() - 40 * DAY).toISOString()
    storage.map.set(VALIDATED_KEY, oldMark)
    const fetchSpy = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', fetchSpy)
    const repo = await loadRepo()

    const assertion = expect(repo.revalidateSession()).rejects.toMatchObject({
      name: 'AuthError',
      code: 'network',
    })
    await vi.advanceTimersByTimeAsync(60_000)
    await assertion

    expect(fetchSpy).toHaveBeenCalled()
    expect(storage.map.has(STORAGE_KEY)).toBe(true)
    expect(storage.map.get(VALIDATED_KEY)).toBe(oldMark)
  }, 20_000)

  it('un 500 del servidor conserva la sesión y la marca (no cierra ni reinicia)', async () => {
    storage.map.set(STORAGE_KEY, persisted(3600))
    const oldMark = new Date(Date.now() - 40 * DAY).toISOString()
    storage.map.set(VALIDATED_KEY, oldMark)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ message: 'server error' }, 500)),
    )
    const repo = await loadRepo()

    await expect(repo.revalidateSession()).rejects.toMatchObject({ code: 'server' })

    expect(storage.map.has(STORAGE_KEY)).toBe(true)
    expect(storage.map.get(VALIDATED_KEY)).toBe(oldMark)
  })

  it('un 403 session_not_found cierra la sesión y borra la marca', async () => {
    storage.map.set(STORAGE_KEY, persisted(3600))
    storage.map.set(VALIDATED_KEY, new Date(Date.now() - 40 * DAY).toISOString())
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error_code: 'session_not_found', msg: 'Session not found' }, 403)),
    )
    const repo = await loadRepo()

    await expect(repo.revalidateSession()).resolves.toEqual({ status: 'signed-out' })

    expect(storage.map.has(STORAGE_KEY)).toBe(false)
    expect(storage.map.has(VALIDATED_KEY)).toBe(false)
  })

  it('un 200 de /user valida y reinicia la ventana de 30 días', async () => {
    storage.map.set(STORAGE_KEY, persisted(3600))
    const oldMark = new Date(Date.now() - 40 * DAY).toISOString()
    storage.map.set(VALIDATED_KEY, oldMark)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          {
            user: {
              id: UUID_A,
              email: EMAIL,
              aud: 'authenticated',
              role: 'authenticated',
              app_metadata: { provider: 'email' },
            },
          },
          200,
        ),
      ),
    )
    const repo = await loadRepo()

    const result = await repo.revalidateSession()

    expect(result.status).toBe('validated')
    expect(storage.map.has(STORAGE_KEY)).toBe(true)
    const mark = storage.map.get(VALIDATED_KEY)
    expect(mark).toBeDefined()
    expect(Date.parse(mark!)).toBeGreaterThan(Date.parse(oldMark) + 39 * DAY)
  })
})
