// @vitest-environment jsdom
// Propósito: La ventana de 30 días solo se marca cuando el servidor confirma la sesión online (getUser, refresh o canje del enlace); un fallo de red no borra ni reinicia nada, un error definitivo cierra la sesión y cerrar sesión borra la marca de esa cuenta.
// Cubre: F149.2 T2 (S6) · Ejecutar: npx vitest run tests/unit/data/cuenta/authRepoRevalidation.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readLastValidatedAt, sessionValidatedStorageKey } from '@/data/sessionRevalidation'
import { sessionValidity } from '@/domain/sessionValidity'

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }))

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}))

const UUID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const EMAIL = 'yo@ejemplo.com'
const STORAGE_KEY = 'sb-ejemplo-auth-token'
const VALIDATED_KEY = sessionValidatedStorageKey(UUID_A)
const DAY = 86_400_000

const supaSession = (overrides: Record<string, unknown> = {}) => ({
  access_token: 'access-token-secreto',
  refresh_token: 'refresh-token-secreto',
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: UUID_A, email: EMAIL, app_metadata: { provider: 'email' } },
  ...overrides,
})

const memoryStorage = () => {
  const map = new Map<string, string>()
  return {
    map,
    getItem: vi.fn((key: string) => map.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void map.set(key, value)),
    removeItem: vi.fn((key: string) => void map.delete(key)),
  }
}

const makeAuthApi = (overrides: Record<string, unknown> = {}) => ({
  getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
  signOut: vi.fn().mockResolvedValue({ error: null }),
  verifyOtp: vi.fn().mockResolvedValue({ data: { user: null, session: null }, error: null }),
  onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
  ...overrides,
})

let storage: ReturnType<typeof memoryStorage>

const setup = async (
  auth: ReturnType<typeof makeAuthApi>,
  persisted: Record<string, unknown> | null = supaSession(),
) => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://ejemplo.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_prueba')
  if (persisted) storage.map.set(STORAGE_KEY, JSON.stringify(persisted))
  vi.stubGlobal('localStorage', storage)
  createClientMock.mockReturnValue({ auth })
  const { createSupabaseAuthRepository } = await import('@/data/repositories/authRepo')
  return createSupabaseAuthRepository({ storage })
}

beforeEach(() => {
  vi.resetModules()
  createClientMock.mockReset()
  storage = memoryStorage()
  window.history.replaceState({}, '', '/')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

describe('authRepo · revalidación online de la sesión', () => {
  it('getUser exitoso reinicia la ventana de 30 días y nunca expone tokens', async () => {
    const old = new Date(Date.now() - 40 * DAY).toISOString()
    storage.map.set(VALIDATED_KEY, old)
    const getUser = vi.fn().mockResolvedValue({ data: { user: { id: UUID_A } }, error: null })
    const repo = await setup(makeAuthApi({ getUser }))

    const result = await repo.revalidateSession()

    expect(getUser).toHaveBeenCalledTimes(1)
    expect(result.status).toBe('validated')
    const validatedAt = result.status === 'validated' ? result.validatedAt : ''
    expect(JSON.stringify(result)).not.toContain('access-token-secreto')
    expect(JSON.stringify(result)).not.toContain('refresh-token-secreto')
    expect(storage.map.get(VALIDATED_KEY)).toBe(validatedAt)
    expect(sessionValidity({ lastValidatedAt: old, now: new Date() }).state).toBe('expired')
    expect(sessionValidity({ lastValidatedAt: validatedAt, now: new Date() })).toMatchObject({
      state: 'valid',
      daysLeft: 30,
    })
    expect(storage.map.has(STORAGE_KEY)).toBe(true)
  })

  it('un fallo de red no reinicia la ventana y conserva la sesión persistida', async () => {
    const old = new Date(Date.now() - 40 * DAY).toISOString()
    storage.map.set(VALIDATED_KEY, old)
    const getUser = vi
      .fn()
      .mockResolvedValueOnce({
        data: { user: null },
        error: { name: 'AuthRetryableFetchError', status: 0, message: 'offline' },
      })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const repo = await setup(makeAuthApi({ getUser }))

    await expect(repo.revalidateSession()).rejects.toMatchObject({ code: 'network' })
    expect(storage.map.get(VALIDATED_KEY)).toBe(old)
    expect(storage.map.has(STORAGE_KEY)).toBe(true)

    await expect(repo.revalidateSession()).rejects.toMatchObject({ code: 'network' })
    expect(storage.map.get(VALIDATED_KEY)).toBe(old)
    expect(storage.map.has(STORAGE_KEY)).toBe(true)
  })

  it('un error definitivo de sesión cierra la sesión, limpia la marca y devuelve signed-out', async () => {
    const old = new Date(Date.now() - 3 * DAY).toISOString()
    storage.map.set(VALIDATED_KEY, old)
    const getUser = vi.fn().mockResolvedValue({
      data: { user: null },
      error: { code: 'refresh_token_not_found', status: 400 },
    })
    const repo = await setup(makeAuthApi({ getUser }))

    await expect(repo.revalidateSession()).resolves.toEqual({ status: 'signed-out' })

    expect(storage.map.has(STORAGE_KEY)).toBe(false)
    expect(storage.map.has(VALIDATED_KEY)).toBe(false)
  })

  it('un error del servidor (503) no cierra la sesión ni toca la ventana', async () => {
    const old = new Date(Date.now() - 3 * DAY).toISOString()
    storage.map.set(VALIDATED_KEY, old)
    const getUser = vi.fn().mockResolvedValue({ data: { user: null }, error: { status: 503 } })
    const repo = await setup(makeAuthApi({ getUser }))

    await expect(repo.revalidateSession()).rejects.toMatchObject({ code: 'server' })
    expect(storage.map.get(VALIDATED_KEY)).toBe(old)
    expect(storage.map.has(STORAGE_KEY)).toBe(true)
  })

  it('getSession con sesión persistida no marca validación (nunca por el reloj del dispositivo)', async () => {
    const repo = await setup(makeAuthApi())

    const session = await repo.getSession()

    expect(session).toMatchObject({ userId: UUID_A })
    expect(storage.map.has(VALIDATED_KEY)).toBe(false)
  })

  it('el canje online del enlace (?code=) marca la validación', async () => {
    window.history.replaceState({}, '', '/?code=codigo-pkce')
    const auth = makeAuthApi({
      getSession: vi.fn().mockResolvedValue({ data: { session: supaSession() }, error: null }),
    })
    const repo = await setup(auth, null)

    const session = await repo.getSession()

    expect(session).toMatchObject({ userId: UUID_A })
    expect(storage.map.has(VALIDATED_KEY)).toBe(true)
  })

  it('verifyOtp y TOKEN_REFRESHED marcan la validación; INITIAL_SESSION no', async () => {
    let callback: ((event: string, session: unknown) => unknown) | null = null
    const auth = makeAuthApi({
      verifyOtp: vi
        .fn()
        .mockResolvedValue({ data: { user: { id: UUID_A }, session: supaSession() }, error: null }),
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => unknown) => {
        callback = cb
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
    })
    const repo = await setup(auth, null)

    const session = await repo.verifyEmailCode(EMAIL, '123456')
    expect(session.userId).toBe(UUID_A)
    expect(storage.map.has(VALIDATED_KEY)).toBe(true)

    storage.map.delete(VALIDATED_KEY)
    const stop = repo.onSessionChange(() => {})
    await vi.waitFor(() => expect(callback).not.toBeNull())

    await callback!('INITIAL_SESSION', supaSession())
    expect(storage.map.has(VALIDATED_KEY)).toBe(false)

    await callback!('TOKEN_REFRESHED', supaSession())
    expect(readLastValidatedAt(UUID_A)).not.toBeNull()
    stop()
  })

  it('signOut borra la marca de validación de esa cuenta', async () => {
    storage.map.set(VALIDATED_KEY, new Date().toISOString())
    const repo = await setup(makeAuthApi())

    await repo.signOut()

    expect(storage.map.has(VALIDATED_KEY)).toBe(false)
    expect(storage.map.has(STORAGE_KEY)).toBe(false)
  })
})
