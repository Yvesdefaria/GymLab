// @vitest-environment jsdom
// Propósito: Textos exactos y comportamiento de la línea de la home, el aviso de «Más» y la pantalla de login con motivo (borrador) de la ventana legacy.
// Cubre: F148.7 S1–S2 (Q3, Q6, Q7, Q12) · Ejecutar: npx vitest run tests/unit/pantallas/cuenta/legacyWindowUi.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '@/i18n'
import { LegacyWindowContext, type LegacyWindowValue } from '@/hooks/legacyWindowContext'
import { LegacyHomeLine } from '@/components/legacy/LegacyHomeLine'
import { LegacyMoreNotice } from '@/components/legacy/LegacyMoreNotice'
import { LegacyLoginPage } from '@/pages/LegacyLoginPage'
import { AuthProvider } from '@/hooks/AuthProvider'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import type { LegacyWindowState } from '@/domain/legacyWindow'
import { makeFakeAuthRepo } from '../../../helpers/cuenta/fakeAuthRepo'

const exportMyData = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('@/hooks/useExportMyData', () => ({
  useExportMyData: () => ({ exportMyData }),
}))

const openWindow: LegacyWindowState = {
  phase: 'open',
  day: 10,
  daysLeft: 81,
  readOnlyFrom: '2027-04-10',
}
const readOnlyWindow: LegacyWindowState = {
  phase: 'readOnly',
  day: 91,
  daysLeft: 0,
  readOnlyFrom: '2027-04-10',
}

const value = (overrides: Partial<LegacyWindowValue> = {}): LegacyWindowValue => ({
  loaded: true,
  window: openWindow,
  isReadOnly: false,
  graceDaysLeft: null,
  popup: null,
  dismissPopup: vi.fn(),
  retryGrace: vi.fn(),
  reportServerFailure: () => undefined,
  ...overrides,
})

const renderWithValue = (node: React.ReactNode, overrides: Partial<LegacyWindowValue> = {}) =>
  render(
    <MemoryRouter>
      <LegacyWindowContext.Provider value={value(overrides)}>{node}</LegacyWindowContext.Provider>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  setAccountsUiEnabledForTests(false)
  useActiveWorkoutStore.getState().reset()
})

afterEach(() => {
  cleanup()
  setAccountsUiEnabledForTests(false)
  useActiveWorkoutStore.getState().reset()
})

describe('línea de la home', () => {
  it('ventana abierta: días restantes, enlace a Más › Cuenta y no se puede cerrar', () => {
    renderWithValue(<LegacyHomeLine />)
    expect(screen.getByText('Quedan 81 días para guardar tus datos en tu cuenta')).toBeTruthy()
    const link = screen.getByRole('link')
    expect(link.getAttribute('href')).toBe('/mas')
    expect(link.textContent).toContain('Iniciar sesión')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('en solo lectura: texto de solo lectura y enlace al login con motivo', () => {
    renderWithValue(<LegacyHomeLine />, {
      window: readOnlyWindow,
      isReadOnly: true,
    })
    expect(screen.getByText('Solo lectura: inicia sesión para seguir registrando')).toBeTruthy()
    const link = screen.getByRole('link', { name: 'Iniciar sesión' })
    expect(link.getAttribute('href')).toBe('/cuenta/iniciar-sesion?reason=readOnly')
  })

  it('en gracia: aviso de servidor y enlace Reintentar', () => {
    const retryGrace = vi.fn()
    renderWithValue(<LegacyHomeLine />, {
      window: readOnlyWindow,
      graceDaysLeft: 3,
      retryGrace,
    })
    expect(
      screen.getByText(
        'No pudimos conectar con el servidor de cuentas. Tienes 3 días más para iniciar sesión',
      ),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(retryGrace).toHaveBeenCalledTimes(1)
  })

  it('no aparece durante un entreno activo (S7)', () => {
    useActiveWorkoutStore.setState({ startedAt: new Date().toISOString() })
    const { container } = renderWithValue(<LegacyHomeLine />)
    expect(container.textContent).toBe('')
  })
})

describe('aviso fijo de Más', () => {
  it('ventana abierta: título, días restantes, barra de progreso y botón de login', () => {
    renderWithValue(<LegacyMoreNotice />)
    expect(screen.getByText('Guarda tus datos en tu cuenta')).toBeTruthy()
    expect(
      screen.getByText(
        'Te quedan 81 de 90 días para usar GymLab sin cuenta. Al iniciar sesión, tus entrenos y tu progreso quedan a salvo y se sincronizan.',
      ),
    ).toBeTruthy()
    expect(screen.getByRole('progressbar')).toBeTruthy()
    const link = screen.getByRole('link', { name: 'Iniciar sesión' })
    expect(link.getAttribute('href')).toBe('/cuenta/iniciar-sesion')
  })

  it('en solo lectura avisa y lleva al login con motivo', () => {
    renderWithValue(<LegacyMoreNotice />, { window: readOnlyWindow, isReadOnly: true })
    expect(screen.getByText('Solo lectura: inicia sesión para seguir registrando')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe(
      '/cuenta/iniciar-sesion?reason=readOnly',
    )
  })

  it('en gracia avisa y permite reintentar', () => {
    const retryGrace = vi.fn()
    renderWithValue(<LegacyMoreNotice />, {
      window: readOnlyWindow,
      graceDaysLeft: 5,
      retryGrace,
    })
    expect(
      screen.getByText(
        'No pudimos conectar con el servidor de cuentas. Tienes 5 días más para iniciar sesión',
      ),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(retryGrace).toHaveBeenCalledTimes(1)
  })
})

describe('pantalla de iniciar sesión con motivo (F148.4 T2)', () => {
  const renderLogin = (entry = '/cuenta/iniciar-sesion') => {
    const { repo } = makeFakeAuthRepo()
    return render(
      <AuthProvider repo={repo} apply={() => 'unchanged'}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/cuenta/iniciar-sesion" element={<LegacyLoginPage />} />
            <Route path="/" element={<div>home</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )
  }

  it('con motivo de solo lectura muestra el aviso, proveedores deshabilitados, correo y exportar', () => {
    setAccountsUiEnabledForTests(true)
    renderLogin('/cuenta/iniciar-sesion?reason=readOnly')
    expect(
      screen.getByText('Tu app está en solo lectura: inicia sesión para seguir registrando.'),
    ).toBeTruthy()
    for (const name of ['Google', 'Apple']) {
      const button = screen.getByRole('button', { name })
      expect((button as HTMLButtonElement).disabled, name).toBe(true)
    }
    expect(screen.getByLabelText('Correo electrónico')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Exportar mis datos' }))
    expect(exportMyData).toHaveBeenCalledTimes(1)
  })

  it('sin motivo no muestra el aviso', () => {
    setAccountsUiEnabledForTests(true)
    renderLogin()
    expect(
      screen.queryByText('Tu app está en solo lectura: inicia sesión para seguir registrando.'),
    ).toBeNull()
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy()
  })

  it('con el interruptor apagado la ruta redirige a la home sin montar la UI', () => {
    renderLogin('/cuenta/iniciar-sesion?reason=readOnly')
    expect(screen.getByText('home')).toBeTruthy()
    expect(screen.queryByText('Iniciar sesión')).toBeNull()
  })
})
