// @vitest-environment jsdom
// Propósito: desde el día 91, si el servidor de cuentas no responde la app sigue completa 7 días, una sola vez desde el primer fallo; «Reintentar» lleva al inicio de sesión cuando vuelve a responder.
// Cubre: F148.7 (Q5/Q8/Q12) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/legacyGrace.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '@/i18n'
import { LegacyWindowProvider } from '@/components/legacy/LegacyWindowProvider'
import { LegacyWindowHost } from '@/components/legacy/LegacyWindowHost'
import { LegacyHomeLine } from '@/components/legacy/LegacyHomeLine'
import { LegacyWindowContext, useLegacyWindow, type LegacyWindowValue } from '@/hooks/legacyWindowContext'
import { LoginFlow } from '@/components/account/LoginFlow'
import { AuthError } from '@/domain/auth'
import { AuthContext, type AuthContextValue } from '@/hooks/authContext'
import { legacyWindowState } from '@/domain/legacyWindow'
import { addLocalDays, toLocalDateStr } from '@/domain/dates'
import { isUserDataReadOnly, setUserDataReadOnly } from '@/data/readOnlyGuard'
import type { AccountServerStatus } from '@/data/accountServerCheck'

const KEY = 'gymlab.legacyGraceFirstFailure'
const today = toLocalDateStr()
const stateAt = (day: number) =>
  legacyWindowState({ cohort: 'legacy', cutoverLocalDate: addLocalDays(today, 1 - day), todayLocalDate: today })

let failLogin: () => void = () => undefined
const Probe = () => {
  const value = useLegacyWindow()
  failLogin = () => value?.reportServerFailure()
  return <LegacyHomeLine />
}
const renderAt = (day: number, checkServer: () => Promise<AccountServerStatus>) =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <LegacyWindowProvider state={stateAt(day)} checkServer={checkServer}>
        <Routes>
          <Route path="/" element={<Probe />} />
          <Route path="/cuenta/iniciar-sesion" element={<div>login-route</div>} />
        </Routes>
        <LegacyWindowHost />
      </LegacyWindowProvider>
    </MemoryRouter>,
  )
const line = () => screen.getByTestId('legacy-home-line').textContent ?? ''
const domWindow = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window

beforeEach(() => {
  vi.stubGlobal('localStorage', domWindow.localStorage)
  domWindow.localStorage.clear()
  setUserDataReadOnly(false)
})
afterEach(() => {
  cleanup()
  setUserDataReadOnly(false)
  vi.unstubAllGlobals()
})

describe('gracia de 7 días', () => {
  it('antes del día 91 no consulta el servidor', async () => {
    const check = vi.fn(async () => 'unreachable' as const)
    renderAt(90, check)
    await act(async () => undefined)
    expect(check).not.toHaveBeenCalled()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('si el servidor no responde guarda el primer fallo, quita el solo lectura y no abre la ventana del día 91', async () => {
    renderAt(91, async () => 'unreachable')
    await waitFor(() => expect(line()).toContain('Tienes 7 días más para iniciar sesión'))
    expect(localStorage.getItem(KEY)).toBe(today)
    expect(isUserDataReadOnly()).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each(['reachable', 'unknown'] as const)('si el estado es «%s» queda en solo lectura con su explicación', async (status) => {
    renderAt(91, async () => status)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull())
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(isUserDataReadOnly()).toBe(true)
  })

  it('mientras consulta no muestra la ventana del día 91', async () => {
    renderAt(91, () => new Promise(() => undefined))
    await act(async () => undefined)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('un fallo posterior no renueva los días', async () => {
    localStorage.setItem(KEY, addLocalDays(today, -5))
    const check = vi.fn(async () => 'unreachable' as const)
    renderAt(96, check)
    await waitFor(() => expect(line()).toContain('Tienes 2 días más'))
    expect(check).not.toHaveBeenCalled()
    act(() => failLogin())
    expect(localStorage.getItem(KEY)).toBe(addLocalDays(today, -5))
  })

  it('agotados los 7 días queda en solo lectura aunque el servidor siga sin responder', async () => {
    const first = addLocalDays(today, -7)
    localStorage.setItem(KEY, first)
    renderAt(98, async () => 'unreachable')
    await waitFor(() => expect(isUserDataReadOnly()).toBe(true))
    expect(localStorage.getItem(KEY)).toBe(first)
  })

  it('un fallo de red al iniciar sesión también la activa', async () => {
    renderAt(91, async () => 'reachable')
    await waitFor(() => expect(isUserDataReadOnly()).toBe(true))
    act(() => failLogin())
    await waitFor(() => expect(line()).toContain('Tienes 7 días más'))
    expect(isUserDataReadOnly()).toBe(false)
  })

  it('un valor guardado ilegible no rompe ni regala días', async () => {
    localStorage.setItem(KEY, 'basura')
    renderAt(91, async () => 'reachable')
    await waitFor(() => expect(isUserDataReadOnly()).toBe(true))
  })
})

describe('LoginFlow', () => {
  it('avisa a la ventana legacy solo si el fallo es de red', async () => {
    const report = vi.fn()
    const sendMagicLink = vi.fn()
    const auth = { configured: true, sendMagicLink, verifyEmailCode: vi.fn(), session: null } as unknown as AuthContextValue
    const value = { reportServerFailure: report } as unknown as LegacyWindowValue
    render(
      <MemoryRouter>
        <AuthContext.Provider value={auth}>
          <LegacyWindowContext.Provider value={value}>
            <LoginFlow />
          </LegacyWindowContext.Provider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
    const submit = async (code: 'rate-limit' | 'network') => {
      sendMagicLink.mockRejectedValueOnce(new AuthError(code))
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'a@b.com' } })
      await act(async () => { fireEvent.submit(screen.getByRole('textbox').closest('form')!) })
    }
    await submit('network')
    expect(report).toHaveBeenCalledTimes(1)
    await submit('rate-limit')
    expect(report).toHaveBeenCalledTimes(1)
  })
})

describe('«Reintentar»', () => {
  it('si el servidor vuelve a responder, lleva a iniciar sesión', async () => {
    localStorage.setItem(KEY, today)
    renderAt(91, async () => 'reachable')
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('login-route')).toBeTruthy()
  })

  it('si sigue sin responder, se queda con los mismos días y el botón vuelve a estar disponible', async () => {
    localStorage.setItem(KEY, addLocalDays(today, -1))
    let answer: (status: AccountServerStatus) => void = () => undefined
    const check = vi.fn(() => new Promise<AccountServerStatus>((resolve) => { answer = resolve }))
    renderAt(92, check)
    const button = (await screen.findByRole('button', { name: 'Reintentar' })) as HTMLButtonElement
    fireEvent.click(button)
    fireEvent.click(button)
    expect(check).toHaveBeenCalledTimes(1)
    expect(button.disabled).toBe(true)
    await act(async () => answer('unreachable'))
    expect(button.disabled).toBe(false)
    expect(line()).toContain('Tienes 6 días más')
    expect(screen.queryByText('login-route')).toBeNull()
  })
})
