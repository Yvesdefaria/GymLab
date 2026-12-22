// @vitest-environment jsdom
// Propósito: La pantalla de login por enlace de correo avisa antes de crear una cuenta nueva (S3), no avisa si la cuenta existe, respeta el cooldown de reenvío, traduce errores a copy amigable, muestra Google deshabilitado con nota y no se muestra durante un entreno activo.
// Cubre: F148.4 T2 (S3, S4, S6) · Ejecutar: npx vitest run tests/unit/pantallas/cuenta/loginFlow.test.tsx
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { i18n } from '@/i18n'
import { en } from '@/i18n/locales/en'
import { AuthProvider } from '@/hooks/AuthProvider'
import { LegacyLoginPage } from '@/pages/LegacyLoginPage'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { AuthError, type AuthErrorCode } from '@/domain/auth'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { makeFakeAuthRepo } from '../../../helpers/cuenta/fakeAuthRepo'

const WARNING_ES =
  'Esta cuenta es nueva. Si ya usabas GymLab con otro correo o con Google, entra con ese'

const renderLogin = ({
  repo,
  entry = '/cuenta/iniciar-sesion',
  apply = vi.fn(),
}: {
  repo: ReturnType<typeof makeFakeAuthRepo>['repo']
  entry?: string
  apply?: (session: unknown) => unknown
}) =>
  render(
    <AuthProvider repo={repo} apply={apply as never}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/cuenta/iniciar-sesion" element={<LegacyLoginPage />} />
          <Route path="/" element={<div>home</div>} />
          <Route path="/entrenamiento/active" element={<div>entreno-activo</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )

const typeEmail = (value = 'yo@ejemplo.com') => {
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value } })
}

const submitEmail = async () => {
  await act(async () => {
    fireEvent.submit(screen.getByLabelText('Correo electrónico').closest('form')!)
  })
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
  useActiveWorkoutStore.getState().reset()
})

afterEach(() => {
  cleanup()
  setAccountsUiEnabledForTests(false)
  useActiveWorkoutStore.getState().reset()
  vi.useRealTimers()
  void i18n.changeLanguage('es')
})

describe('login con enlace de correo (F148.4 T2)', () => {
  it('cuenta nueva: pide primero createIfMissing:false, avisa con el texto S3 literal y al confirmar reenvía con createIfMissing:true', async () => {
    const { repo } = makeFakeAuthRepo()
    ;(repo.sendMagicLink as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new AuthError('user-not-found'))
      .mockResolvedValueOnce(undefined)
    renderLogin({ repo })
    typeEmail()
    await submitEmail()

    expect(await screen.findByText(WARNING_ES)).toBeTruthy()
    expect(repo.sendMagicLink).toHaveBeenNthCalledWith(1, 'yo@ejemplo.com', {
      createIfMissing: false,
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sí, crear cuenta y enviar enlace' }))
    })

    expect(await screen.findByText('Revisa tu correo')).toBeTruthy()
    expect(screen.getByText(/yo@ejemplo\.com/)).toBeTruthy()
    expect(repo.sendMagicLink).toHaveBeenNthCalledWith(2, 'yo@ejemplo.com', {
      createIfMissing: true,
    })
  })

  it('cuenta nueva: «Cambiar de correo» vuelve al formulario sin crear la cuenta', async () => {
    const { repo } = makeFakeAuthRepo()
    ;(repo.sendMagicLink as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new AuthError('user-not-found'),
    )
    renderLogin({ repo })
    typeEmail('otro@ejemplo.com')
    await submitEmail()
    await screen.findByText(WARNING_ES)

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar de correo' }))
    expect(screen.queryByText(WARNING_ES)).toBeNull()
    expect((screen.getByLabelText('Correo electrónico') as HTMLInputElement).value).toBe(
      'otro@ejemplo.com',
    )
    expect(repo.sendMagicLink).toHaveBeenCalledTimes(1)
  })

  it('cuenta existente: no muestra el aviso de cuenta nueva y pasa directo a «Revisa tu correo»', async () => {
    const { repo } = makeFakeAuthRepo()
    renderLogin({ repo })
    typeEmail()
    await submitEmail()

    expect(await screen.findByText('Revisa tu correo')).toBeTruthy()
    expect(screen.queryByText(WARNING_ES)).toBeNull()
    expect(repo.sendMagicLink).toHaveBeenCalledTimes(1)
    expect(repo.sendMagicLink).toHaveBeenCalledWith('yo@ejemplo.com', {
      createIfMissing: false,
    })
  })

  it('reenvío con cooldown de 60 s: deshabilita el botón, muestra la cuenta regresiva y recién después reenvía', async () => {
    vi.useFakeTimers()
    const { repo } = makeFakeAuthRepo()
    renderLogin({ repo })
    typeEmail()
    await submitEmail()

    const resend = () => screen.getByRole('button', { name: /Reenviar enlace/ }) as HTMLButtonElement
    expect(screen.getByText('Revisa tu correo')).toBeTruthy()
    expect(resend().disabled).toBe(true)
    expect(resend().textContent).toContain('60')

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(resend().textContent).toContain('59')

    act(() => {
      vi.advanceTimersByTime(59_000)
    })
    expect(resend().disabled).toBe(false)
    expect(resend().textContent).toBe('Reenviar enlace')

    await act(async () => {
      fireEvent.click(resend())
    })
    expect(repo.sendMagicLink).toHaveBeenCalledTimes(2)
    expect(resend().disabled).toBe(true)
  })

  it.each<[AuthErrorCode, string]>([
    ['rate-limit', 'Demasiados intentos. Inténtalo más tarde.'],
    ['invalid-email', 'Ese correo no es válido. Revísalo.'],
    ['network', 'No pudimos conectar. Inténtalo de nuevo.'],
    ['not-configured', 'Las cuentas no están disponibles en esta compilación.'],
    ['server', 'El servidor de cuentas falló. Inténtalo de nuevo.'],
    ['unknown', 'No pudimos iniciar sesión. Inténtalo de nuevo.'],
  ])('mapea el error %s a copy amigable', async (code, copy) => {
    const { repo } = makeFakeAuthRepo()
    ;(repo.sendMagicLink as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new AuthError(code))
    renderLogin({ repo })
    typeEmail()
    await submitEmail()
    expect((await screen.findByRole('alert')).textContent).toBe(copy)
  })

  it('Google y Apple están visibles pero deshabilitados con una nota corta', () => {
    const { repo } = makeFakeAuthRepo()
    renderLogin({ repo })
    const google = screen.getByRole('button', { name: 'Google' }) as HTMLButtonElement
    const apple = screen.getByRole('button', { name: 'Apple' }) as HTMLButtonElement
    expect(google.disabled).toBe(true)
    expect(apple.disabled).toBe(true)
    expect(screen.getByText('Próximamente')).toBeTruthy()
  })

  it('sin configuración de Supabase (not-configured) deshabilita el login y no rompe la pantalla', async () => {
    const { repo } = makeFakeAuthRepo({
      onSessionChange: vi.fn(() => {
        throw new AuthError('not-configured')
      }),
    })
    renderLogin({ repo })
    expect(
      await screen.findByText('Las cuentas no están disponibles en esta compilación.'),
    ).toBeTruthy()
    expect((screen.getByLabelText('Correo electrónico') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Enviar enlace' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
  })

  it('mantiene el motivo opcional de solo lectura', async () => {
    const { repo } = makeFakeAuthRepo()
    renderLogin({ repo, entry: '/cuenta/iniciar-sesion?reason=readOnly' })
    expect(
      await screen.findByText('Tu app está en solo lectura: inicia sesión para seguir registrando.'),
    ).toBeTruthy()
  })

  it('nunca se muestra durante un entreno activo: redirige al entreno', () => {
    useActiveWorkoutStore.setState({ startedAt: new Date().toISOString() })
    const { repo } = makeFakeAuthRepo()
    renderLogin({ repo })
    expect(screen.getByText('entreno-activo')).toBeTruthy()
    expect(screen.queryByLabelText('Correo electrónico')).toBeNull()
  })

  it('en inglés muestra el aviso de cuenta nueva equivalente', async () => {
    i18n.addResourceBundle('en', 'translation', en, true, true)
    await i18n.changeLanguage('en')
    const { repo } = makeFakeAuthRepo()
    ;(repo.sendMagicLink as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new AuthError('user-not-found'),
    )
    renderLogin({ repo })
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'yo@ejemplo.com' },
    })
    await act(async () => {
      fireEvent.submit(screen.getByLabelText('Email').closest('form')!)
    })
    await waitFor(() =>
      expect(
        screen.getByText(
          'This account is new. If you used GymLab with another email or Google, sign in with that one',
        ),
      ).toBeTruthy(),
    )
  })
})
