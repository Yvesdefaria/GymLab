// @vitest-environment jsdom
// Propósito: Presencia de sesión sin red (F149.1): getSession lee la sesión persistida sin red, cuenta la sesión aunque el SDK falle al refrescar por red y nunca expone tokens.
// Cubre: F149.1 T1 (S2, S5) · Ejecutar: npx vitest run tests/unit/data/cuenta/authOfflineSession.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }))

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}))

const UUID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const EMAIL = 'yo@ejemplo.com'
const STORAGE_KEY = 'sb-ejemplo-auth-token'
const ACCESS_SECRET = 'access-token-secreto-no-debe-salir'
const REFRESH_SECRET = 'refresh-token-secreto-no-debe-salir'

const EXPIRED_AT = Math.floor(Date.now() / 1000) - 60
const persisted = (expiresAt = EXPIRED_AT) =>
  JSON.stringify({
    access_token: ACCESS_SECRET,
    refresh_token: REFRESH_SECRET,
    expires_at: expiresAt,
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: UUID_A, email: EMAIL, app_metadata: { provider: 'email' } },
  })

const makeAuthApi = (overrides: Record<string, unknown> = {}) => ({
  getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
  ...overrides,
})

const setEnv = () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://ejemplo.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_prueba')
}

const memoryStorage = (values: Record<string, string> = {}) => {
  const map = new Map(Object.entries(values))
  return {
    getItem: vi.fn((key: string) => map.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void map.set(key, value)),
    removeItem: vi.fn((key: string) => void map.delete(key)),
    map,
  }
}

const loadFactory = async () => {
  const mod = await import('@/data/repositories/authRepo')
  return mod.createSupabaseAuthRepository
}

let webStorage: ReturnType<typeof memoryStorage>

beforeEach(() => {
  vi.resetModules()
  createClientMock.mockReset()
  webStorage = memoryStorage()
  vi.stubGlobal('localStorage', webStorage)
  window.history.replaceState({}, '', '/')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

describe('authRepo · sesión persistida sin red (F149.1)', () => {
  it('devuelve la sesión persistida sin llamar al SDK (sin red) y sin exponer tokens', async () => {
    setEnv()
    webStorage.map.set(STORAGE_KEY, persisted())
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    const session = await repo.getSession()

    expect(session).toEqual({
      userId: UUID_A,
      email: EMAIL,
      expiresAt: new Date(EXPIRED_AT * 1000).toISOString(),
      method: 'email',
    })
    expect(auth.getSession).not.toHaveBeenCalled()
    const serialized = JSON.stringify(session)
    expect(serialized).not.toContain(ACCESS_SECRET)
    expect(serialized).not.toContain(REFRESH_SECRET)
  })

  it('si el SDK intenta refrescar y falla por red, la sesión persistida sigue presente y no se borra', async () => {
    setEnv()
    const storage = memoryStorage({ [STORAGE_KEY]: persisted() })
    const auth = makeAuthApi({
      getSession: vi.fn().mockResolvedValue({
        data: { session: null },
        error: { name: 'AuthRetryableFetchError', status: 0, message: 'offline' },
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository({ storage })

    // Con la ruta de solo lectura persistida no se llama al SDK.
    await expect(repo.getSession()).resolves.toMatchObject({ userId: UUID_A })
    expect(storage.map.get(STORAGE_KEY)).toBe(persisted())

    // Si el SDK sí se llama (p. ej. callback pendiente) y falla por red, la sesión
    // persistida sigue contando como presente.
    window.history.replaceState({}, '', '/?code=codigo-pkce')
    await expect(repo.getSession()).resolves.toMatchObject({ userId: UUID_A })
    expect(storage.removeItem).not.toHaveBeenCalled()
    storage.map.set(STORAGE_KEY, persisted())
    expect(storage.map.get(STORAGE_KEY)).toBe(persisted())
  })

  it('un INITIAL_SESSION null tras un fallo de red no cierra la sesión persistida', async () => {
    setEnv()
    webStorage.map.set(STORAGE_KEY, persisted())
    let callback: ((event: string, session: unknown) => unknown) | null = null
    const auth = makeAuthApi({
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => unknown) => {
        callback = cb
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const events: unknown[] = []
    const stop = repo.onSessionChange((session) => events.push(session))
    await vi.waitFor(() => expect(callback).not.toBeNull())

    await callback!('INITIAL_SESSION', null)
    await Promise.resolve()

    expect(events).toEqual([])
    expect(webStorage.map.get(STORAGE_KEY)).toBe(persisted())
    stop()
  })

  it('un SIGNED_OUT explícito sí cierra la sesión y limpia la sesión persistida', async () => {
    setEnv()
    webStorage.map.set(STORAGE_KEY, persisted())
    let callback: ((event: string, session: unknown) => unknown) | null = null
    const auth = makeAuthApi({
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => unknown) => {
        callback = cb
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const events: unknown[] = []
    const stop = repo.onSessionChange((session) => events.push(session))
    await vi.waitFor(() => expect(callback).not.toBeNull())

    await callback!('SIGNED_OUT', null)

    expect(events).toEqual([null])
    await vi.waitFor(() => expect(webStorage.map.has(STORAGE_KEY)).toBe(false))
    stop()
  })

  it.each([
    'refresh_token_not_found',
    'refresh_token_already_used',
    'session_expired',
    'session_not_found',
    'invalid_grant',
  ])('un error definitivo (%s) limpia la sesión persistida y devuelve null', async (code) => {
    setEnv()
    webStorage.map.set(STORAGE_KEY, persisted())
    window.history.replaceState({}, '', '/?code=codigo-pendiente')
    const auth = makeAuthApi({
      getSession: vi.fn().mockResolvedValue({
        data: { session: null },
        error: { status: 400, code },
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.getSession()).resolves.toBeNull()
    expect(webStorage.map.has(STORAGE_KEY)).toBe(false)
  })

  it('con ?code= pendiente no usa la sesión vieja: deja que el SDK canjee el código', async () => {
    setEnv()
    webStorage.map.set(STORAGE_KEY, persisted())
    window.history.replaceState({}, '', '/?code=codigo-nuevo')
    const fresh = {
      access_token: 'otro',
      refresh_token: 'otro-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: '11111111-2222-4333-8444-555555555555', email: 'otro@ejemplo.com' },
    }
    const auth = makeAuthApi({
      getSession: vi.fn(async () => {
        window.history.replaceState({}, '', '/')
        return { data: { session: fresh }, error: null }
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    const session = await repo.getSession()
    expect(auth.getSession).toHaveBeenCalledTimes(1)
    expect(session?.userId).toBe('11111111-2222-4333-8444-555555555555')
  })
})
