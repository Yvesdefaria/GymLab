// @vitest-environment jsdom
// Propósito: La UI y la guardia reflejan la validez de la sesión (aviso a ≤7 días, solo lectura al vencer, «Reconectar» que reinicia la ventana al validar online); revalida al arrancar y al volver a primer plano o recuperar la conexión; un fallo de red no reinicia ni cierra la sesión; el reloj atrasado no revive una sesión vencida.
// Cubre: F149.2 T2 (S6) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/sessionValidity.test.tsx
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/hooks/AuthProvider'
import { SessionValidityProvider } from '@/components/account/SessionValidityProvider'
import { SessionMoreNotice } from '@/components/account/SessionMoreNotice'
import { SessionHomeLine } from '@/components/account/SessionHomeLine'
import { useSessionValidity } from '@/hooks/sessionValidityContext'
import { isUserDataReadOnly, setReadOnlyReason } from '@/data/readOnlyGuard'
import { observeNow } from '@/data/sessionClock'
import { STORAGE_KEYS } from '@/contracts/storage'
import { AuthError } from '@/domain/auth'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { i18n } from '@/i18n'
import { es } from '@/i18n/locales/es'
import { en } from '@/i18n/locales/en'
import { makeFakeAuthRepo, SESSION_A } from '../../../helpers/cuenta/fakeAuthRepo'

const platformMock = vi.hoisted(() => ({
  native: false,
  listeners: [] as Array<(state: { isActive: boolean }) => void>,
}))

vi.mock('@/platform', () => ({
  isNative: () => platformMock.native,
  onAppStateChange: vi.fn(async (cb: (state: { isActive: boolean }) => void) => {
    platformMock.listeners.push(cb)
    return { remove: async () => {} }
  }),
}))

const DAY = 86_400_000
const VALIDATED_KEY = `${STORAGE_KEYS.sessionValidatedPrefix}${SESSION_A.userId}`
const WARNING_ES = 'Conéctate a internet en los próximos 7 días para mantener tu sesión'
const WARNING_EN = 'Connect to the internet in the next 7 days to keep your session'

const memoryStorage = () => {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
  }
}

let storage: ReturnType<typeof memoryStorage>

const setOnline = (online: boolean) => {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online })
}

const seedValidatedDaysAgo = (days: number): string => {
  const iso = new Date(Date.now() - days * DAY).toISOString()
  storage.map.set(VALIDATED_KEY, iso)
  return iso
}

const seedValidatedHoursAgo = (hours: number): string => {
  const iso = new Date(Date.now() - hours * 3_600_000).toISOString()
  storage.map.set(VALIDATED_KEY, iso)
  return iso
}

const Probe = () => {
  const value = useSessionValidity()
  return <span data-testid="probe">{value ? `${value.state}:${value.daysLeft}` : 'none'}</span>
}

const makeWrapper = (repo: ReturnType<typeof makeFakeAuthRepo>['repo'], apply = vi.fn()) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
      <AuthProvider repo={repo} apply={apply}>
        <SessionValidityProvider>{children}</SessionValidityProvider>
      </AuthProvider>
    </MemoryRouter>
  )
  return { Wrapper, apply }
}

beforeEach(async () => {
  vi.clearAllMocks()
  platformMock.native = false
  platformMock.listeners.length = 0
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
  setOnline(true)
  i18n.addResourceBundle('es', 'translation', es, true, true)
  i18n.addResourceBundle('en', 'translation', en, true, true)
  await i18n.changeLanguage('es')
  useActiveWorkoutStore.getState().reset()
  setReadOnlyReason('session-expired', false)
  setReadOnlyReason('legacy-window', false)
})

afterEach(async () => {
  cleanup()
  useActiveWorkoutStore.getState().reset()
  setReadOnlyReason('session-expired', false)
  setReadOnlyReason('legacy-window', false)
  delete (window.navigator as unknown as { onLine?: unknown }).onLine
  vi.useRealTimers()
  await i18n.changeLanguage('es')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('aviso de sesión a ≤7 días', () => {
  it('a los 23 días (quedan 7) muestra el aviso discreto en Más y en la home', async () => {
    setOnline(false)
    seedValidatedDaysAgo(23)
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const { Wrapper } = makeWrapper(repo)

    render(<><SessionHomeLine /><SessionMoreNotice /></>, { wrapper: Wrapper })

    await waitFor(() =>
      expect(within(screen.getByTestId('session-home-line')).getByText(WARNING_ES)).toBeTruthy(),
    )
    expect(within(screen.getByTestId('session-more-notice')).getByText(WARNING_ES)).toBeTruthy()
  })

  it('el mismo aviso existe en inglés', async () => {
    await i18n.changeLanguage('en')
    setOnline(false)
    seedValidatedDaysAgo(23)
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const { Wrapper } = makeWrapper(repo)

    render(<SessionMoreNotice />, { wrapper: Wrapper })

    expect(await screen.findByText(WARNING_EN)).toBeTruthy()
  })

  it('el plural del aviso es correcto para 1 día en español e inglés', async () => {
    setOnline(false)
    seedValidatedHoursAgo(29 * 24 + 12)
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const { Wrapper } = makeWrapper(repo)

    render(<SessionMoreNotice />, { wrapper: Wrapper })

    expect(
      await screen.findByText('Conéctate a internet en el próximo día para mantener tu sesión'),
    ).toBeTruthy()
    await i18n.changeLanguage('en')
    expect(
      await screen.findByText('Connect to the internet in the next day to keep your session'),
    ).toBeTruthy()
  })

  it('el plural del aviso es correcto para 5 días en español e inglés', async () => {
    setOnline(false)
    seedValidatedHoursAgo(25 * 24)
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const { Wrapper } = makeWrapper(repo)

    render(<SessionMoreNotice />, { wrapper: Wrapper })

    expect(
      await screen.findByText('Conéctate a internet en los próximos 5 días para mantener tu sesión'),
    ).toBeTruthy()
    await i18n.changeLanguage('en')
    expect(
      await screen.findByText('Connect to the internet in the next 5 days to keep your session'),
    ).toBeTruthy()
  })

  it('a los 22 días (quedan 8) no muestra ningún aviso', async () => {
    setOnline(false)
    seedValidatedDaysAgo(22)
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const { Wrapper } = makeWrapper(repo)

    render(<><Probe /><SessionHomeLine /><SessionMoreNotice /></>, { wrapper: Wrapper })

    expect(await screen.findByText('valid:8')).toBeTruthy()
    expect(screen.queryByTestId('session-home-line')).toBeNull()
    expect(screen.queryByTestId('session-more-notice')).toBeNull()
  })

  it('durante un entreno activo no interrumpe con avisos (S7)', async () => {
    setOnline(false)
    seedValidatedDaysAgo(23)
    useActiveWorkoutStore.setState({ startedAt: new Date().toISOString() })
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const { Wrapper } = makeWrapper(repo)

    render(<><Probe /><SessionHomeLine /><SessionMoreNotice /></>, { wrapper: Wrapper })

    expect(await screen.findByText('warning:7')).toBeTruthy()
    expect(screen.queryByTestId('session-home-line')).toBeNull()
    expect(screen.queryByTestId('session-more-notice')).toBeNull()
    // La guardia sigue marcando solo lectura si vence (el entreno exento se resuelve en la guardia).
    expect(isUserDataReadOnly()).toBe(false)
  })
})

describe('sesión vencida y reconexión', () => {
  it('vencida: aviso claro, solo lectura y «Reconectar» reinicia la ventana al validar online', async () => {
    setOnline(false)
    seedValidatedDaysAgo(31)
    const revalidateSession = vi.fn(async () => ({
      status: 'validated' as const,
      validatedAt: new Date().toISOString(),
    }))
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper, apply } = makeWrapper(repo)

    render(<SessionMoreNotice />, { wrapper: Wrapper })

    expect(await screen.findByText(/Tu sesión venció/)).toBeTruthy()
    expect(isUserDataReadOnly()).toBe(true)
    expect(revalidateSession).not.toHaveBeenCalled()

    setOnline(true)
    fireEvent.click(screen.getByRole('button', { name: 'Reconectar' }))

    await waitFor(() => expect(revalidateSession).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(isUserDataReadOnly()).toBe(false))
    expect(screen.queryByTestId('session-expired-notice')).toBeNull()
    expect(screen.queryByTestId('session-more-notice')).toBeNull()
    expect(apply).not.toHaveBeenCalledWith(null)
  })

  it('al arrancar con red, revalida una vez y reinicia la ventana', async () => {
    setOnline(true)
    seedValidatedDaysAgo(31)
    const revalidateSession = vi.fn(async () => ({
      status: 'validated' as const,
      validatedAt: new Date().toISOString(),
    }))
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper } = makeWrapper(repo)

    render(<Probe />, { wrapper: Wrapper })

    expect(await screen.findByText('valid:30')).toBeTruthy()
    expect(revalidateSession).toHaveBeenCalledTimes(1)
    expect(isUserDataReadOnly()).toBe(false)
  })

  it('si «Reconectar» falla por red, sigue vencida, avisa y no cierra ni borra nada', async () => {
    setOnline(true)
    const old = seedValidatedDaysAgo(31)
    const revalidateSession = vi.fn(async () => {
      throw new AuthError('network')
    })
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper, apply } = makeWrapper(repo)

    render(<SessionMoreNotice />, { wrapper: Wrapper })

    await waitFor(() => expect(revalidateSession).toHaveBeenCalled())
    expect(await screen.findByRole('button', { name: 'Reconectar' })).toBeTruthy()
    expect(isUserDataReadOnly()).toBe(true)
    expect(apply).not.toHaveBeenCalledWith(null)
    expect(storage.map.get(VALIDATED_KEY)).toBe(old)

    fireEvent.click(screen.getByRole('button', { name: 'Reconectar' }))

    expect(
      await screen.findByText('No pudimos conectar. Inténtalo cuando tengas internet.'),
    ).toBeTruthy()
    expect(isUserDataReadOnly()).toBe(true)
    expect(apply).not.toHaveBeenCalledWith(null)
    expect(storage.map.get(VALIDATED_KEY)).toBe(old)
  })

  it('un error definitivo en la revalidación vuelve al flujo de cierre de sesión', async () => {
    setOnline(true)
    seedValidatedDaysAgo(31)
    const revalidateSession = vi.fn(async () => ({ status: 'signed-out' as const }))
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper, apply } = makeWrapper(repo)

    render(<Probe />, { wrapper: Wrapper })

    await waitFor(() => expect(apply).toHaveBeenCalledWith(null))
    expect(revalidateSession).toHaveBeenCalledTimes(1)
    expect(isUserDataReadOnly()).toBe(false)
  })
})

describe('disparadores de revalidación y reloj monótono', () => {
  it('al recuperar la conexión intenta validar de nuevo', async () => {
    setOnline(false)
    seedValidatedDaysAgo(10)
    const revalidateSession = vi.fn(async () => ({
      status: 'validated' as const,
      validatedAt: new Date().toISOString(),
    }))
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper } = makeWrapper(repo)

    render(<Probe />, { wrapper: Wrapper })
    expect(await screen.findByText('valid:20')).toBeTruthy()
    expect(revalidateSession).not.toHaveBeenCalled()

    setOnline(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => expect(revalidateSession).toHaveBeenCalledTimes(1))
  })

  it('al volver a primer plano en nativo intenta validar de nuevo', async () => {
    platformMock.native = true
    setOnline(false)
    seedValidatedDaysAgo(10)
    const revalidateSession = vi.fn(async () => ({
      status: 'validated' as const,
      validatedAt: new Date().toISOString(),
    }))
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper } = makeWrapper(repo)

    render(<Probe />, { wrapper: Wrapper })
    expect(await screen.findByText('valid:20')).toBeTruthy()
    await waitFor(() => expect(platformMock.listeners.length).toBeGreaterThan(0))
    expect(revalidateSession).not.toHaveBeenCalled()

    setOnline(true)
    act(() => {
      for (const listener of platformMock.listeners) listener({ isActive: true })
    })
    await waitFor(() => expect(revalidateSession).toHaveBeenCalledTimes(1))
  })

  it('dos primeros planos dentro de 12 h no repiten getUser; pasadas 12 h vuelve a validar', async () => {
    setOnline(true)
    const revalidateSession = vi.fn(async () => ({
      status: 'validated' as const,
      validatedAt: new Date().toISOString(),
    }))
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper } = makeWrapper(repo)

    render(<Probe />, { wrapper: Wrapper })
    expect(await screen.findByText('valid:30')).toBeTruthy()
    expect(revalidateSession).toHaveBeenCalledTimes(1)

    for (let i = 0; i < 2; i += 1) {
      await act(async () => {
        window.dispatchEvent(new Event('online'))
        await Promise.resolve()
      })
    }
    expect(revalidateSession).toHaveBeenCalledTimes(1)

    const base = Date.now()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(base + 13 * 3_600_000))
    await act(async () => {
      window.dispatchEvent(new Event('online'))
      await Promise.resolve()
    })
    await waitFor(() => expect(revalidateSession).toHaveBeenCalledTimes(2))
  })

  it('el estado vencido valida al instante aunque la marca sea reciente (< 12 h)', async () => {
    setOnline(true)
    const revalidateSession = vi.fn(async () => ({
      status: 'validated' as const,
      validatedAt: observeNow().toISOString(),
    }))
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper } = makeWrapper(repo)
    storage.map.set(VALIDATED_KEY, new Date().toISOString())
    storage.map.set(
      STORAGE_KEYS.sessionClockHighest,
      new Date(Date.now() + 31 * DAY).toISOString(),
    )

    render(<Probe />, { wrapper: Wrapper })

    await waitFor(() => expect(revalidateSession).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('valid:30')).toBeTruthy()
  })

  it('el estado warning valida al instante aunque la marca sea reciente (< 12 h)', async () => {
    setOnline(true)
    const revalidateSession = vi.fn(async () => ({
      status: 'validated' as const,
      validatedAt: observeNow().toISOString(),
    }))
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      revalidateSession,
    })
    const { Wrapper } = makeWrapper(repo)
    storage.map.set(VALIDATED_KEY, new Date().toISOString())
    storage.map.set(
      STORAGE_KEYS.sessionClockHighest,
      new Date(Date.now() + 25 * DAY).toISOString(),
    )

    render(<Probe />, { wrapper: Wrapper })

    await waitFor(() => expect(revalidateSession).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('valid:30')).toBeTruthy()
  })

  it('con el reloj atrasado una sesión ya vencida sigue vencida y en solo lectura', async () => {
    setOnline(false)
    const now = Date.now()
    storage.map.set(VALIDATED_KEY, new Date(now).toISOString())
    storage.map.set(STORAGE_KEYS.sessionClockHighest, new Date(now + 31 * DAY).toISOString())
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const { Wrapper } = makeWrapper(repo)

    render(<Probe />, { wrapper: Wrapper })

    expect(await screen.findByText('expired:0')).toBeTruthy()
    expect(isUserDataReadOnly()).toBe(true)
  })
})
