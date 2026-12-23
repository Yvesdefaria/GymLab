// @vitest-environment jsdom
// Propósito: En nativo (F148.4 T3/T5): la sesión de Supabase usa el almacenamiento seguro (sin localStorage), el redirect del enlace usa com.gymlab.app://auth-callback, appUrlOpen/getLaunchUrl canjean el code PKCE una sola vez, ignoran URLs ajenas, avisan si el canje falla y no loguean URL ni código.
// Cubre: F148.4 T3/T5 (S5, S7, S8, L11) · Ejecutar: npx vitest run tests/unit/data/cuenta/authNative.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }))

const hoisted = vi.hoisted(() => {
  const state = { native: true, launchUrl: undefined as string | undefined }
  const urlListeners: Array<(event: { url: string }) => void> = []
  const platformCalls: string[] = []
  const getLaunchUrl = vi.fn(async () => {
    platformCalls.push('getLaunchUrl')
    return state.launchUrl ? { url: state.launchUrl } : null
  })
  const onUrlOpen = vi.fn(async (cb: (event: { url: string }) => void) => {
    platformCalls.push('onUrlOpen')
    urlListeners.push(cb)
    return { remove: async () => undefined }
  })
  const secureValues = new Map<string, string>()
  const secureGetItem = vi.fn(async (key: string) => secureValues.get(key) ?? null)
  const secureSetItem = vi.fn(async (key: string, value: string) => {
    secureValues.set(key, value)
  })
  const secureRemoveItem = vi.fn(async (key: string) => {
    secureValues.delete(key)
  })
  return {
    state,
    urlListeners,
    platformCalls,
    getLaunchUrl,
    onUrlOpen,
    secureValues,
    secureGetItem,
    secureSetItem,
    secureRemoveItem,
  }
})

vi.mock('@/platform', () => ({
  isNative: () => hoisted.state.native,
  getLaunchUrl: hoisted.getLaunchUrl,
  onUrlOpen: hoisted.onUrlOpen,
}))

vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: {
    getItem: hoisted.secureGetItem,
    setItem: hoisted.secureSetItem,
    removeItem: hoisted.secureRemoveItem,
  },
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}))

const EMAIL = 'yo@ejemplo.com'
const NATIVE_REDIRECT = 'com.gymlab.app://auth-callback'
const CALLBACK_CODE = 'code-secreto-123'
const CALLBACK_URL = `${NATIVE_REDIRECT}?code=${CALLBACK_CODE}`

const makeAuthApi = (overrides: Record<string, unknown> = {}) => ({
  getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  signInWithOAuth: vi
    .fn()
    .mockResolvedValue({ data: { provider: 'google', url: 'https://x' }, error: null }),
  signInWithOtp: vi.fn().mockResolvedValue({ data: { user: null, session: null }, error: null }),
  signOut: vi.fn().mockResolvedValue({ error: null }),
  onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
  exchangeCodeForSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  ...overrides,
})

const setEnv = () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://ejemplo.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_prueba')
}

const loadFactory = async () => {
  const mod = await import('@/data/repositories/authRepo')
  return mod.createSupabaseAuthRepository
}

const optionsOf = (callIndex = 0) =>
  createClientMock.mock.calls[callIndex][2] as {
    auth: {
      storage?: {
        getItem: (key: string) => Promise<string | null>
        setItem: (key: string, value: string) => Promise<void>
        removeItem: (key: string) => Promise<void>
      }
    }
  }

const callbackListener = async () => {
  await vi.waitFor(() => expect(hoisted.urlListeners.length).toBe(1))
  return hoisted.urlListeners[0]
}

beforeEach(() => {
  vi.resetModules()
  createClientMock.mockReset()
  hoisted.state.native = true
  hoisted.state.launchUrl = undefined
  hoisted.urlListeners.length = 0
  hoisted.platformCalls.length = 0
  hoisted.getLaunchUrl.mockClear()
  hoisted.onUrlOpen.mockClear()
  hoisted.secureValues.clear()
  hoisted.secureGetItem.mockClear()
  hoisted.secureSetItem.mockClear()
  hoisted.secureRemoveItem.mockClear()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('authRepo nativo (F148.4 T3)', () => {
  it('inyecta el almacenamiento seguro en la sesión de Supabase y nunca usa localStorage', async () => {
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    await repo.getSession()

    const storage = optionsOf().auth.storage
    expect(storage).toBeDefined()

    const lsGet = vi.spyOn(Storage.prototype, 'getItem')
    const lsSet = vi.spyOn(Storage.prototype, 'setItem')
    const lsRemove = vi.spyOn(Storage.prototype, 'removeItem')

    await storage!.setItem('sb-ejemplo-auth-token', '{"refresh_token":"r"}')
    await expect(storage!.getItem('sb-ejemplo-auth-token')).resolves.toBe(
      '{"refresh_token":"r"}',
    )
    await storage!.removeItem('sb-ejemplo-auth-token')
    await expect(storage!.getItem('sb-ejemplo-auth-token')).resolves.toBeNull()

    expect(hoisted.secureSetItem).toHaveBeenCalledWith(
      'sb-ejemplo-auth-token',
      '{"refresh_token":"r"}',
    )
    expect(hoisted.secureGetItem).toHaveBeenCalledWith('sb-ejemplo-auth-token')
    expect(hoisted.secureRemoveItem).toHaveBeenCalledWith('sb-ejemplo-auth-token')
    expect(lsGet).not.toHaveBeenCalled()
    expect(lsSet).not.toHaveBeenCalled()
    expect(lsRemove).not.toHaveBeenCalled()
  })

  it('si el almacenamiento seguro falla: error tipado, sin sesión y sin caer a localStorage', async () => {
    setEnv()
    hoisted.secureGetItem.mockRejectedValueOnce(new Error('keystore caído'))
    const auth = makeAuthApi({
      getSession: vi.fn(async () => {
        await optionsOf().auth.storage!.getItem('sb-ejemplo-auth-token')
        return { data: { session: null }, error: null }
      }),
    })
    createClientMock.mockReturnValue({ auth })
    const lsGet = vi.spyOn(Storage.prototype, 'getItem')
    const lsSet = vi.spyOn(Storage.prototype, 'setItem')
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await expect(repo.getSession()).rejects.toMatchObject({
      name: 'SecureStorageError',
      code: 'secure-storage',
    })
    expect(lsGet).not.toHaveBeenCalled()
    expect(lsSet).not.toHaveBeenCalled()
  })

  it('el enlace por correo y OAuth vuelven por com.gymlab.app://auth-callback', async () => {
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()

    await repo.sendMagicLink(EMAIL)
    expect(auth.signInWithOtp).toHaveBeenLastCalledWith({
      email: EMAIL,
      options: { emailRedirectTo: NATIVE_REDIRECT, shouldCreateUser: true },
    })

    await repo.signInWithGoogle()
    expect(auth.signInWithOAuth).toHaveBeenLastCalledWith({
      provider: 'google',
      options: { redirectTo: NATIVE_REDIRECT },
    })
  })

  it('appUrlOpen canjea el code una sola vez, ignora URLs ajenas y no loguea URL ni código', async () => {
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    await repo.getSession()
    const listener = await callbackListener()

    const logSpies = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'debug'),
    ]
    const { logger } = await import('@/lib/logger')
    const loggerSpies = [
      vi.spyOn(logger, 'debug'),
      vi.spyOn(logger, 'info'),
      vi.spyOn(logger, 'warn'),
      vi.spyOn(logger, 'error'),
    ]

    listener({ url: CALLBACK_URL })
    listener({ url: CALLBACK_URL })
    expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1)
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith(CALLBACK_CODE)

    for (const foreign of [
      'com.gymlab.app://pasos',
      'com.gymlab.app://pasos?code=x',
      'com.gymlab.app://auth-callback',
      'com.gymlab.app://auth-callback?error=access_denied',
      'https://app.gymlab.dev/auth/callback?code=x',
      'otro://auth-callback?code=x',
      'no-es-una-url',
    ]) {
      listener({ url: foreign })
    }
    expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1)

    const calls = JSON.stringify([
      ...logSpies.flatMap((spy) => spy.mock.calls),
      ...loggerSpies.flatMap((spy) => spy.mock.calls),
    ])
    expect(calls).not.toContain(CALLBACK_CODE)
    expect(calls).not.toContain('auth-callback')
  })

  it('si el canje falla no loguea ni rompe y no reintenta el mismo code', async () => {
    setEnv()
    const auth = makeAuthApi({
      exchangeCodeForSession: vi.fn().mockRejectedValue(new Error('invalid grant')),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    await repo.getSession()
    const listener = await callbackListener()

    const logSpies = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
    ]
    listener({ url: CALLBACK_URL })
    await vi.waitFor(() => expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    listener({ url: CALLBACK_URL })
    expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1)

    const calls = JSON.stringify(logSpies.flatMap((spy) => spy.mock.calls))
    expect(calls).not.toContain(CALLBACK_CODE)
    expect(calls).not.toContain('auth-callback')
  })

  it('arranque en frío: getLaunchUrl entrega el code y appUrlOpen con la misma URL no lo repite', async () => {
    setEnv()
    hoisted.state.launchUrl = 'com.gymlab.app://auth-callback?code=cold-code'
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    await repo.getSession()

    await vi.waitFor(() => expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1))
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('cold-code')

    const listener = await callbackListener()
    listener({ url: 'com.gymlab.app://auth-callback?code=cold-code' })
    expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1)
  })

  it('si el canje del deep link falla avisa una sola vez por onLinkError y no loguea URL ni código', async () => {
    setEnv()
    const auth = makeAuthApi({
      exchangeCodeForSession: vi
        .fn()
        .mockResolvedValue({ data: null, error: { status: 403, code: 'flow_state_expired' } }),
    })
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const listener = vi.fn()
    repo.onLinkError(listener)
    await repo.getSession()
    const listenerCb = await callbackListener()
    const logSpies = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
    ]

    listenerCb({ url: CALLBACK_URL })
    listenerCb({ url: CALLBACK_URL })

    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(1)
    const calls = JSON.stringify(logSpies.flatMap((spy) => spy.mock.calls))
    expect(calls).not.toContain(CALLBACK_CODE)
    expect(calls).not.toContain('auth-callback')
  })

  it('un deep link de callback con error del proveedor (enlace vencido) también avisa', async () => {
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    const listener = vi.fn()
    repo.onLinkError(listener)
    await repo.getSession()
    const listenerCb = await callbackListener()

    listenerCb({ url: `${NATIVE_REDIRECT}?error=access_denied&error_code=otp_expired` })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled()
  })

  it('en web no toca @capacitor/app ni inyecta almacenamiento seguro (SDK default)', async () => {
    hoisted.state.native = false
    setEnv()
    const auth = makeAuthApi()
    createClientMock.mockReturnValue({ auth })
    const createSupabaseAuthRepository = await loadFactory()
    const repo = createSupabaseAuthRepository()
    await repo.getSession()

    expect(optionsOf().auth.storage).toBeUndefined()
    expect(hoisted.platformCalls).toEqual([])
    expect(hoisted.secureGetItem).not.toHaveBeenCalled()
  })
})
