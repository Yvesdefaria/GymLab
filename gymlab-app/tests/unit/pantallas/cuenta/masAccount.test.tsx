// @vitest-environment jsdom
// Propósito: «Más» muestra la cuenta actual (correo y método) y «Cerrar sesión» con confirmación; al confirmar cierra sesión (vuelve a la anónima) y al no tener sesión ofrece «Iniciar sesión».
// Cubre: F148.4 T2 (S3, S6) · Ejecutar: npx vitest run tests/unit/pantallas/cuenta/masAccount.test.tsx
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { AuthProvider } from '@/hooks/AuthProvider'
import { MasPage } from '@/pages/MasPage'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { AuthError } from '@/domain/auth'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { makeFakeAuthRepo, SESSION_A } from '../../../helpers/cuenta/fakeAuthRepo'

vi.mock('@/hooks/useAvatar', () => ({
  useAvatar: () => ({ avatarUri: '', setAvatar: vi.fn() }),
}))
vi.mock('@/hooks/useProfileName', () => ({
  useProfileName: () => ({ name: 'Yves', setName: vi.fn() }),
}))
vi.mock('@/hooks/useActiveProgram', () => ({
  useActiveProgram: () => ({ routine: null }),
}))
vi.mock('@/hooks/usePeriodization', () => ({
  usePeriodization: () => ({ activePlan: null }),
}))

const renderMas = (
  repo: ReturnType<typeof makeFakeAuthRepo>['repo'],
  apply: (session: unknown) => unknown = vi.fn(),
) =>
  render(
    <AuthProvider repo={repo} apply={apply as never}>
      <MemoryRouter initialEntries={['/mas']}>
        <MasPage />
      </MemoryRouter>
    </AuthProvider>,
  )

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
  useActiveWorkoutStore.getState().reset()
})

afterEach(() => {
  cleanup()
  setAccountsUiEnabledForTests(false)
  useActiveWorkoutStore.getState().reset()
})

describe('«Más» con cuenta (F148.4 T2)', () => {
  it('sin sesión muestra el acceso «Iniciar sesión» y ningún correo', async () => {
    const { repo } = makeFakeAuthRepo()
    renderMas(repo)
    const link = await screen.findByRole('link', { name: 'Iniciar sesión' })
    expect(link.getAttribute('href')).toBe('/cuenta/iniciar-sesion')
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull()
  })

  it('con sesión muestra correo y método, y el logout pide confirmación antes de cerrar sesión', async () => {
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const apply = vi.fn()
    renderMas(repo, apply)
    expect(await screen.findByText('yo@ejemplo.com')).toBeTruthy()
    expect(screen.getByText('Enlace por correo')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('¿Cerrar sesión?')).toBeTruthy()
    expect(within(dialog).getByText('Tus datos siguen guardados en este teléfono.')).toBeTruthy()
    expect(repo.signOut).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(repo.signOut).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const confirmDialog = await screen.findByRole('alertdialog')
    await act(async () => {
      fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cerrar sesión' }))
    })
    await waitFor(() => expect(repo.signOut).toHaveBeenCalledTimes(1))
    expect(apply).toHaveBeenLastCalledWith(null)
    expect(await screen.findByRole('link', { name: 'Iniciar sesión' })).toBeTruthy()
  })

  it('si el logout falla muestra copy amigable y conserva la sesión visible', async () => {
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => SESSION_A),
      signOut: vi.fn(async () => {
        throw new AuthError('network')
      }),
    })
    renderMas(repo)
    await screen.findByText('yo@ejemplo.com')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const dialog = await screen.findByRole('alertdialog')
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar sesión' }))
    })
    expect((await screen.findByRole('alert')).textContent).toBe(
      'No pudimos cerrar la sesión. Inténtalo de nuevo.',
    )
    expect(screen.getByText('yo@ejemplo.com')).toBeTruthy()
  })
})
