// @vitest-environment jsdom
// Propósito: Las ventanas emergentes de los días 1/60/80/87/90 aparecen una sola vez cada una y la de solo lectura se muestra una sola vez en el primer uso desde el día 91 (≥ 91) explicando el solo lectura; el proveedor enciende la guardia de solo lectura.
// Cubre: F148.7 S1–S2, S4 (Q3, Q11, L4) · Ejecutar: npx vitest run tests/unit/pantallas/cuenta/legacyWindowPopups.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '@/i18n'
import { LegacyWindowProvider } from '@/components/legacy/LegacyWindowProvider'
import { LegacyWindowHost } from '@/components/legacy/LegacyWindowHost'
import { legacyWindowState } from '@/domain/legacyWindow'
import { addLocalDays } from '@/domain/dates'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { isUserDataReadOnly, setUserDataReadOnly } from '@/data/readOnlyGuard'

const exportMyData = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('@/hooks/useExportMyData', () => ({
  useExportMyData: () => ({ exportMyData }),
}))

const CUT = '2027-01-10'
const stateAt = (day: number) =>
  legacyWindowState({
    cohort: 'legacy',
    cutoverLocalDate: CUT,
    todayLocalDate: addLocalDays(CUT, day - 1),
  })

const renderHost = (state = stateAt(1)) =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <LegacyWindowProvider state={state}>
        <Routes>
          <Route path="/" element={<div>home</div>} />
          <Route path="/cuenta/iniciar-sesion" element={<div>login-route</div>} />
        </Routes>
        <LegacyWindowHost />
      </LegacyWindowProvider>
    </MemoryRouter>,
  )

const domWindow = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('localStorage', domWindow.localStorage)
  domWindow.localStorage.clear()
  setUserDataReadOnly(false)
  useActiveWorkoutStore.getState().reset()
})

afterEach(() => {
  cleanup()
  setUserDataReadOnly(false)
  useActiveWorkoutStore.getState().reset()
  vi.unstubAllGlobals()
})

describe('ventanas emergentes de la ventana legacy', () => {
  it('día 1: muestra la novedad y «Ahora no» la marca vista para siempre', () => {
    const first = renderHost(stateAt(1))
    expect(screen.getByRole('dialog').textContent).toContain('NOVEDAD')
    expect(screen.getByText('Ahora GymLab tiene cuentas')).toBeTruthy()
    expect(
      screen.getByText(
        'Tus datos siguen en este teléfono. Para no perderlos si cambias de móvil o se borra la app, guárdalos en una cuenta.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('90 días').tagName).toBe('STRONG')
    expect(screen.getByRole('dialog').textContent).toContain(
      'Tienes 90 días para hacerlo. Después, la app quedará en solo lectura hasta que inicies sesión.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()

    renderHost(stateAt(1))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([
    [60, 31],
    [80, 11],
    [87, 4],
  ])('día %i: etiqueta con %i días restantes y «Recordármelo más tarde»', (day, daysLeft) => {
    const first = renderHost(stateAt(day))
    expect(screen.getByRole('dialog').textContent).toContain(`QUEDAN ${daysLeft} DÍAS`)
    expect(screen.getByText('Guarda tus datos en tu cuenta')).toBeTruthy()
    expect(
      screen.getByText(
        `En ${daysLeft} días la app pasará a solo lectura: podrás ver tus datos, pero no registrar entrenos nuevos hasta iniciar sesión.`,
      ),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recordármelo más tarde' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()

    renderHost(stateAt(day))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('día 90: último día, login y exportar sin mostrar dos veces', () => {
    const first = renderHost(stateAt(90))
    expect(screen.getByRole('dialog').textContent).toContain('ÚLTIMO DÍA')
    expect(screen.getByText('Mañana la app pasa a solo lectura')).toBeTruthy()
    expect(
      screen.getByText('Inicia sesión hoy para seguir registrando sin interrupciones. Tus datos no se borran.'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Exportar mis datos' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }))
    expect(screen.getByText('login-route')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()

    renderHost(stateAt(90))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('día 91: ventana única de solo lectura y login con motivo', () => {
    const first = renderHost(stateAt(91))
    expect(screen.getByRole('dialog').textContent).toContain('SOLO LECTURA')
    expect(screen.getByText('Tu app está en solo lectura')).toBeTruthy()
    expect(
      screen.getByText(
        'Tus datos siguen aquí y puedes verlos todos. Para registrar entrenos y cambios nuevos, inicia sesión.',
      ),
    ).toBeTruthy()
    const login = screen.getByRole('link', { name: 'Iniciar sesión' })
    expect(login.getAttribute('href')).toBe('/cuenta/iniciar-sesion?reason=readOnly')
    fireEvent.click(login)
    expect(screen.getByText('login-route')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()

    renderHost(stateAt(91))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('día 93: la ventana de solo lectura se muestra al primer uso ≥ 91 y no se repite', () => {
    const first = renderHost(stateAt(93))
    expect(screen.getByRole('dialog').textContent).toContain('SOLO LECTURA')
    expect(screen.getByText('Tu app está en solo lectura')).toBeTruthy()
    expect(
      screen.getByText(
        'Tus datos siguen aquí y puedes verlos todos. Para registrar entrenos y cambios nuevos, inicia sesión.',
      ),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe(
      '/cuenta/iniciar-sesion?reason=readOnly',
    )
    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()

    renderHost(stateAt(93))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('abrir el día 91 y después el 92 muestra la ventana de solo lectura una sola vez', () => {
    const first = renderHost(stateAt(91))
    expect(screen.getByRole('dialog').textContent).toContain('SOLO LECTURA')
    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()

    renderHost(stateAt(92))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('otros días no hay ventana emergente', () => {
    renderHost(stateAt(2))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('el proveedor activa la guardia de solo lectura según la fase y la libera al desmontar', () => {
    const readOnly = renderHost(stateAt(91))
    expect(isUserDataReadOnly()).toBe(true)
    readOnly.unmount()
    expect(isUserDataReadOnly()).toBe(false)

    renderHost(stateAt(10))
    expect(isUserDataReadOnly()).toBe(false)
  })

  it('ninguna ventana emergente se muestra durante un entreno activo (S7)', () => {
    useActiveWorkoutStore.setState({ startedAt: new Date().toISOString() })
    renderHost(stateAt(1))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
