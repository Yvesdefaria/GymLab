// @vitest-environment jsdom
// Propósito: AuthRepository sobre Supabase EU (F148.4 T1/T5): cliente perezoso con PKCE, solo AuthSession hacia afuera (sin tokens), magic link con shouldCreateUser, código de 6 dígitos (verifyOtp type email) con errores tipados, aviso de enlace fallido y sin filtrar credenciales a logs/telemetría.
// Cubre: F148.4 T1/T5 (S2, S6, S10, L11) · Ejecutar: npx vitest run tests/unit/data/cuenta/authRepo.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }))

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}))

const UUID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACCESS_SECRET = 'access-token-secreto-no-debe-salir'
const REFRESH_SECRET = 'refresh-token-secreto-no-debe-salir'
const EMAIL = 'yo@ejemplo.com'

const supaSession = (overrides: Record<string, unknown> = {}) => ({
  access_token: ACCESS_SECRET,
  refresh_token: REFRESH_SECRET,
  expires_at: 1893456000,
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: UUID_A, email: EMAIL },
  ...overrides,
})

const makeAuthApi = (overrides: Record<string, unknown> = {}) => ({
  getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  signInWithOAuth: vi
    .fn()
    .mockResolvedValue({ data: { provider: 'google', url: 'https://auth.ejemplo/google' }, error: null }),
  signInWithOtp: vi.fn().mockResolvedValue({ data: { user: null, session: null }, error: null }),
  verifyOtp: vi.fn().mockResolvedValue({ data: { user: null, session: null }, error: null }),
  signOut: vi.fn().mockResolvedValue({ error: null }),
  onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
  ...overrides,
})

const setEnv = (url = 'https://ejemplo.supabase.co', key = 'sb_publishable_prueba') => {
  vi.stubEnv('VITE_SUPABASE_URL', url)
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', key)
}

const loadFactory = async () => {
  const mod = await import('@/data/repositories/authRepo')
  return mod.createSupabaseAuthRepository
}

beforeEach(() => {
  vi.resetModules()
  createClientMock.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('authRepo Supabase', () => {
  it('no carga el SDK ni crea el cliente al importar el módulo', async () => {
    setEnv()
    const mod = await import('@/data/repositories/authRepo')
    expect(mod.authRepo).toBeDefined()
    expect(createClientMock).not.toHaveBeenCalled()
  })

  it.each([
    ['sb_secret_x', 'clave secreta'],
    [`x.${btoa('{"role":"service_role"}')}.y`, 'JWT service_role'],
  ])('rechaza %s (%s) como not-configured sin crear el cliente', async (key) => {
    setEnv('https://ejemplo.supabase.co', key)
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    await expect(repo.getSession()).rejects.toEqual(
      expect.objectContaining({ name: 'AuthError', code: 'not-configured' }),
    )
    expect(createClientMock).not.toHaveBeenCalled()
  })

  it('sin URL o clave responde error tipado not-configured y no crea el cliente', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const expected = expect.objectContaining({ name: 'AuthError', code: 'not-configured' })
    await expect(repo.getSession()).rejects.toEqual(expected)
    await expect(repo.sendMagicLink(EMAIL)).rejects.toEqual(expected)
    await expect(repo.signOut()).rejects.toEqual(expected)
    expect(() => repo.onSessionChange(() => {})).toThrow(
      expect.objectContaining({ name: 'AuthError', code: 'not-configured' }),
    )
    expect(createClientMock).not.toHaveBeenCalled()
  })

  it('crea el cliente en el primer uso con PKCE, persistSession y detectSessionInUrl (una sola vez)', async () => {
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    expect(createClientMock).not.toHaveBeenCalled()

    await repo.getSession()
    await repo.getSession()

    expect(createClientMock).toHaveBeenCalledTimes(1)
    const [url, key, options] = createClientMock.mock.calls[0]
    expect(url).toBe('https://ejemplo.supabase.co')
    expect(key).toBe('sb_publishable_prueba')
    expect(options).toMatchObject({
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
    expect((options as { auth: Record<string, unknown> }).auth.storage).toBeUndefined()
  })

  it('inyecta storage cuando se provee (punto de entrada para el almacenamiento seguro de T3)', async () => {
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const storage = { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() }
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository({ storage })
    await repo.getSession()
    const options = createClientMock.mock.calls[0][2] as { auth: { storage?: unknown } }
    expect(options.auth.storage).toBe(storage)
  })

  it('mapea la sesión del SDK a AuthSession sin exponer tokens', async () => {
    setEnv()
    const auth = makeAuthApi({
      getSession: vi.fn().mockResolvedValue({ data: { session: supaSession() }, error: null }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    const session = await repo.getSession()
    expect(session).toEqual({
      userId: UUID_A,
      email: EMAIL,
      expiresAt: '2030-01-01T00:00:00.000Z',
      method: 'email',
    })
    expect(Object.keys(session!).sort()).toEqual(['email', 'expiresAt', 'method', 'userId'])
    const serialized = JSON.stringify(session)
    expect(serialized).not.toContain(ACCESS_SECRET)
    expect(serialized).not.toContain(REFRESH_SECRET)
  })

  it('getSession devuelve null sin sesión y mapea errores del SDK a códigos tipados', async () => {
    setEnv()
    const auth = makeAuthApi({
      getSession: vi
        .fn()
        .mockResolvedValueOnce({ data: { session: null }, error: null })
        .mockResolvedValueOnce({ data: { session: null }, error: { status: 503 } })
        .mockResolvedValueOnce({ data: { session: null }, error: { status: 0 } }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.getSession()).resolves.toBeNull()
    await expect(repo.getSession()).rejects.toMatchObject({ name: 'AuthError', code: 'server' })
    await expect(repo.getSession()).rejects.toMatchObject({ name: 'AuthError', code: 'network' })
  })

  it('sendMagicLink normaliza el correo, pasa redirect y shouldCreateUser true/false', async () => {
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const redirect = `${window.location.origin}/`

    await repo.sendMagicLink('  Yo@Ejemplo.COM ')
    expect(auth.signInWithOtp).toHaveBeenLastCalledWith({
      email: EMAIL,
      options: { emailRedirectTo: redirect, shouldCreateUser: true },
    })

    await repo.sendMagicLink(EMAIL, { createIfMissing: false })
    expect(auth.signInWithOtp).toHaveBeenLastCalledWith({
      email: EMAIL,
      options: { emailRedirectTo: redirect, shouldCreateUser: false },
    })

    await repo.sendMagicLink(EMAIL, { createIfMissing: true })
    expect(auth.signInWithOtp).toHaveBeenLastCalledWith({
      email: EMAIL,
      options: { emailRedirectTo: redirect, shouldCreateUser: true },
    })
  })

  it('mapea rate-limit, correo inválido y usuario inexistente a códigos propios', async () => {
    setEnv()
    const auth = makeAuthApi({
      signInWithOtp: vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: { status: 429, code: 'over_email_send_rate_limit' } })
        .mockResolvedValueOnce({ data: null, error: { status: 400, code: 'email_address_invalid' } })
        .mockResolvedValueOnce({ data: null, error: { status: 400, code: 'user_not_found' } })
        .mockResolvedValueOnce({ data: null, error: { status: 422, code: 'otp_disabled' } }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.sendMagicLink(EMAIL)).rejects.toMatchObject({ code: 'rate-limit' })
    await expect(repo.sendMagicLink(EMAIL)).rejects.toMatchObject({ code: 'invalid-email' })
    await expect(repo.sendMagicLink(EMAIL)).rejects.toMatchObject({ code: 'user-not-found' })
    await expect(repo.sendMagicLink(EMAIL)).rejects.toMatchObject({ code: 'user-not-found' })
  })

  it('mapea el método google desde app_metadata de la sesión', async () => {
    setEnv()
    const auth = makeAuthApi({
      getSession: vi.fn().mockResolvedValue({
        data: {
          session: supaSession({
            user: { id: UUID_A, email: EMAIL, app_metadata: { provider: 'google' } },
          }),
        },
        error: null,
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    await expect(repo.getSession()).resolves.toMatchObject({ method: 'google' })
  })

  it('sendMagicLink rechaza un correo inválido sin crear el cliente ni llamar al SDK', async () => {
    setEnv()
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.sendMagicLink('no-es-un-correo')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'invalid-email',
    })
    expect(createClientMock).not.toHaveBeenCalled()
  })

  it('sendMagicLink y signOut propagan errores tipados del SDK (rate limit y servidor)', async () => {
    setEnv()
    const auth = makeAuthApi({
      signInWithOtp: vi.fn().mockResolvedValue({ data: null, error: { status: 429 } }),
      signOut: vi.fn().mockResolvedValue({ error: { status: 500 } }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.sendMagicLink(EMAIL)).rejects.toMatchObject({ name: 'AuthError', code: 'rate-limit' })
    await expect(repo.signOut()).rejects.toMatchObject({ name: 'AuthError', code: 'server' })
  })

  it('signInWithGoogle abre OAuth de Google con el redirect de la app', async () => {
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await repo.signInWithGoogle()
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    })
  })

  it('onSessionChange entrega AuthSession mapeada, null al salir y devuelve unsubscribe', async () => {
    setEnv()
    const unsubscribe = vi.fn()
    let callback: ((event: string, session: unknown) => void) | null = null
    const auth = makeAuthApi({
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
        callback = cb
        return { data: { subscription: { unsubscribe } } }
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const listener = vi.fn()

    const stop = repo.onSessionChange(listener)
    await vi.waitFor(() => expect(callback).not.toBeNull())

    callback!('SIGNED_IN', supaSession())
    const mapped = listener.mock.calls[0][0] as Record<string, unknown>
    expect(mapped).toEqual({
      userId: UUID_A,
      email: EMAIL,
      expiresAt: '2030-01-01T00:00:00.000Z',
      method: 'email',
    })
    expect(JSON.stringify(mapped)).not.toContain(ACCESS_SECRET)
    expect(JSON.stringify(mapped)).not.toContain(REFRESH_SECRET)

    callback!('SIGNED_OUT', null)
    expect(listener).toHaveBeenLastCalledWith(null)

    stop()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    callback!('SIGNED_IN', supaSession())
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('nunca manda tokens ni correos al logger ni a la telemetría', async () => {
    setEnv()
    const auth = makeAuthApi({
      getSession: vi.fn().mockResolvedValue({ data: { session: supaSession() }, error: null }),
      signInWithOtp: vi.fn().mockResolvedValue({ data: null, error: { status: 500 } }),
      verifyOtp: vi.fn().mockResolvedValue({ data: null, error: { status: 400, code: 'validation_failed' } }),
    })
    createClientMock.mockReturnValue({ auth })
    const { logger } = await import('@/lib/logger')
    const telemetry = await import('@/lib/telemetry')
    const logSpies = [
      vi.spyOn(logger, 'debug'),
      vi.spyOn(logger, 'info'),
      vi.spyOn(logger, 'warn'),
      vi.spyOn(logger, 'error'),
    ]
    const trackSpy = vi.spyOn(telemetry, 'track')
    const reportSpy = vi.spyOn(telemetry, 'reportError')
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await repo.getSession()
    await expect(repo.sendMagicLink(EMAIL)).rejects.toMatchObject({ code: 'server' })
    await expect(repo.verifyEmailCode(EMAIL, '654321')).rejects.toMatchObject({ code: 'invalid-code' })
    await repo.signOut()

    const calls = JSON.stringify([
      ...logSpies.flatMap((spy) => spy.mock.calls),
      ...trackSpy.mock.calls,
      ...reportSpy.mock.calls,
    ])
    expect(calls).not.toContain(ACCESS_SECRET)
    expect(calls).not.toContain(REFRESH_SECRET)
    expect(calls).not.toContain(EMAIL)
    expect(calls).not.toContain('654321')
    expect(calls).not.toContain('sb_publishable_prueba')
  })
})

describe('authRepo verifyEmailCode (F148.4 T5 · S10)', () => {
  it('canjea el código con verifyOtp type email, normaliza correo y código y devuelve AuthSession sin tokens', async () => {
    setEnv()
    const auth = makeAuthApi({
      verifyOtp: vi.fn().mockResolvedValue({
        data: { user: { id: UUID_A, email: EMAIL }, session: supaSession() },
        error: null,
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    const session = await repo.verifyEmailCode('  Yo@Ejemplo.COM ', ' 123 456 ')

    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: '123456', type: 'email' })
    expect(session).toEqual({
      userId: UUID_A,
      email: EMAIL,
      expiresAt: '2030-01-01T00:00:00.000Z',
      method: 'email',
    })
    const serialized = JSON.stringify(session)
    expect(serialized).not.toContain(ACCESS_SECRET)
    expect(serialized).not.toContain(REFRESH_SECRET)
  })

  it('rechaza correo inválido o código sin 6 dígitos sin crear el cliente', async () => {
    setEnv()
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.verifyEmailCode('no-es-correo', '123456')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'invalid-email',
    })
    await expect(repo.verifyEmailCode(EMAIL, '12345')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'invalid-code',
    })
    await expect(repo.verifyEmailCode(EMAIL, 'abcdef')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'invalid-code',
    })
    expect(createClientMock).not.toHaveBeenCalled()
  })

  it('mapea los códigos del SDK: otp_expired → code-expired, validation_failed → invalid-code y rate limit reutilizado', async () => {
    setEnv()
    const auth = makeAuthApi({
      verifyOtp: vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: { status: 403, code: 'otp_expired' } })
        .mockResolvedValueOnce({ data: null, error: { status: 400, code: 'validation_failed' } })
        .mockResolvedValueOnce({ data: null, error: { status: 429, code: 'over_email_send_rate_limit' } }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.verifyEmailCode(EMAIL, '123456')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'code-expired',
    })
    await expect(repo.verifyEmailCode(EMAIL, '123456')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'invalid-code',
    })
    await expect(repo.verifyEmailCode(EMAIL, '12345x')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'invalid-code',
    })
    await expect(repo.verifyEmailCode(EMAIL, '123456')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'rate-limit',
    })
  })

  it('si verifyOtp no devuelve sesión responde error tipado unknown', async () => {
    setEnv()
    const auth = makeAuthApi({
      verifyOtp: vi.fn().mockResolvedValue({ data: { user: null, session: null }, error: null }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.verifyEmailCode(EMAIL, '123456')).rejects.toMatchObject({
      name: 'AuthError',
      code: 'unknown',
    })
  })
})

describe('authRepo aviso de enlace fallido en web (F148.4 T5 · L11)', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/')
  })

  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it('si el canje del ?code= falla (sin sesión y el código sigue en la URL) avisa sin loguear URL/código y limpia la URL', async () => {
    window.history.replaceState({}, '', '/?code=codigo-web-secreto')
    setEnv()
    const auth = makeAuthApi({
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    })
    createClientMock.mockReturnValue({ auth })
    const logSpies = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'debug'),
    ]
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const listener = vi.fn()
    const stop = repo.onLinkError(listener)

    await expect(repo.getSession()).resolves.toBeNull()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('')
    const calls = JSON.stringify(logSpies.flatMap((spy) => spy.mock.calls))
    expect(calls).not.toContain('codigo-web-secreto')
    expect(calls).not.toContain('code=')
    stop()
  })

  it('si el proveedor devuelve error_code en la URL también avisa y limpia la URL', async () => {
    window.history.replaceState({}, '', '/?error=access_denied&error_code=otp_expired')
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const listener = vi.fn()
    repo.onLinkError(listener)

    await expect(repo.getSession()).resolves.toBeNull()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('')
  })

  it('si el canje web sale bien (el SDK limpia el ?code= y devuelve sesión) no avisa', async () => {
    window.history.replaceState({}, '', '/?code=codigo-web-bueno')
    setEnv()
    const auth = makeAuthApi({
      getSession: vi.fn(async () => {
        window.history.replaceState({}, '', '/')
        return { data: { session: supaSession() }, error: null }
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const listener = vi.fn()
    repo.onLinkError(listener)

    await expect(repo.getSession()).resolves.toMatchObject({ userId: UUID_A })
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('web callback sin falsos positivos', () => {
  afterEach(() => { window.history.replaceState({}, '', '/') })
  it('query ajena no avisa ni toca la URL', async () => {
    window.history.replaceState({}, '', '/cuenta/iniciar-sesion?reason=readOnly&tab=x')
    setEnv(); createClientMock.mockReturnValue({ auth: makeAuthApi() })
    const repo = (await loadFactory())(); const listener = vi.fn(); repo.onLinkError(listener)
    await expect(repo.getSession()).resolves.toBeNull()
    expect(listener).not.toHaveBeenCalled()
    expect(window.location.pathname + window.location.search).toBe('/cuenta/iniciar-sesion?reason=readOnly&tab=x')
  })
  it('canje fallido conserva parámetros ajenos', async () => {
    window.history.replaceState({}, '', '/mas?reason=readOnly&code=zzz')
    setEnv(); createClientMock.mockReturnValue({ auth: makeAuthApi() })
    const repo = (await loadFactory())(); const listener = vi.fn(); repo.onLinkError(listener)
    await repo.getSession()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(window.location.pathname + window.location.search).toBe('/mas?reason=readOnly')
  })
})
