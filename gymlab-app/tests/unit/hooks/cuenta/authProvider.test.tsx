// @vitest-environment jsdom
// Propósito: El provider de auth carga el cliente al arrancar (canje PKCE), conecta onSessionChange con accountSession.applySession, canjea el código de 6 dígitos, expone el aviso de enlace fallido, captura el throw not-configured sin romper la app y al cerrar sesión vuelve a la base anónima.
// Cubre: F148.4 T2/T5 (S3, S4, S6, S10, A3, A4, L11) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/authProvider.test.tsx
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/hooks/AuthProvider'
import { useAuth } from '@/hooks/authContext'
import { AuthError } from '@/domain/auth'
import { SecureStorageError } from '@/platform/secureStorage'
import { makeFakeAuthRepo, SESSION_A } from '../../../helpers/cuenta/fakeAuthRepo'

const wrapperFor = (repo: ReturnType<typeof makeFakeAuthRepo>['repo'], apply = vi.fn()) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <AuthProvider repo={repo} apply={apply}>
      {children}
    </AuthProvider>
  )
  return { Wrapper, apply }
}

describe('AuthProvider (F148.4 T2)', () => {
  it('al montar carga el cliente (getSession) y suscribe onSessionChange para canjear el enlace PKCE', async () => {
    const { repo } = makeFakeAuthRepo()
    const { Wrapper } = wrapperFor(repo)
    renderHook(() => useAuth(), { wrapper: Wrapper })

    await waitFor(() => expect(repo.getSession).toHaveBeenCalledTimes(1))
    expect(repo.onSessionChange).toHaveBeenCalledTimes(1)
  })

  it('una sesión nueva se aplica a la base activa y una misma cuenta no se vuelve a aplicar', async () => {
    const { repo, emit } = makeFakeAuthRepo()
    const apply = vi.fn()
    const { Wrapper } = wrapperFor(repo, apply)
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper })
    await waitFor(() => expect(repo.getSession).toHaveBeenCalled())
    apply.mockClear()

    act(() => emit(SESSION_A))
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenLastCalledWith(SESSION_A)
    expect(result.current.session).toEqual(SESSION_A)

    act(() => emit({ ...SESSION_A, expiresAt: '2031-01-01T00:00:00.000Z' }))
    expect(apply).toHaveBeenCalledTimes(1)

    act(() => emit(null))
    expect(apply).toHaveBeenLastCalledWith(null)
    expect(result.current.session).toBeNull()
  })

  it('si onSessionChange lanza not-configured no rompe: deja la UI de login deshabilitada', async () => {
    const { repo } = makeFakeAuthRepo({
      onSessionChange: vi.fn(() => {
        throw new AuthError('not-configured')
      }),
    })
    const { Wrapper } = wrapperFor(repo)
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.configured).toBe(false))
    expect(repo.getSession).not.toHaveBeenCalled()
  })

  it('si getSession responde not-configured tampoco rompe el arranque', async () => {
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => {
        throw new AuthError('not-configured')
      }),
    })
    const { Wrapper } = wrapperFor(repo)
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.configured).toBe(false))
  })

  it('un error de red al arrancar no deshabilita el login (se puede reintentar)', async () => {
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => {
        throw new AuthError('network')
      }),
    })
    const { Wrapper } = wrapperFor(repo)
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper })

    await waitFor(() => expect(repo.getSession).toHaveBeenCalled())
    expect(result.current.configured).toBe(true)
  })

  it('si el almacenamiento seguro falla al arrancar queda sin sesión (signed out) sin romper', async () => {
    const getSession = vi.fn(async () => {
      throw new SecureStorageError()
    })
    const { repo } = makeFakeAuthRepo({ getSession })
    const apply = vi.fn()
    const { Wrapper } = wrapperFor(repo, apply)
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper })

    await waitFor(() => expect(getSession).toHaveBeenCalled())
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(result.current.session).toBeNull()
    expect(result.current.configured).toBe(true)
    expect(apply).not.toHaveBeenCalled()
  })

  it('verifyEmailCode canjea el código y aplica la sesión devuelta aunque el proveedor no emita el evento', async () => {
    const { repo } = makeFakeAuthRepo()
    const apply = vi.fn()
    const { Wrapper } = wrapperFor(repo, apply)
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper })
    await waitFor(() => expect(repo.getSession).toHaveBeenCalled())
    apply.mockClear()

    let session: unknown
    await act(async () => {
      session = await result.current.verifyEmailCode('yo@ejemplo.com', '123456')
    })

    expect(repo.verifyEmailCode).toHaveBeenCalledWith('yo@ejemplo.com', '123456')
    expect(session).toEqual(SESSION_A)
    expect(apply).toHaveBeenCalledWith(SESSION_A)
    expect(result.current.session).toEqual(SESSION_A)
  })

  it('avisa cuando el enlace falla y limpia el aviso al llegar una sesión', async () => {
    const { repo, emit, emitLinkError } = makeFakeAuthRepo()
    const { Wrapper } = wrapperFor(repo)
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper })
    await waitFor(() => expect(repo.getSession).toHaveBeenCalled())
    expect(result.current.linkError).toBe(false)

    act(() => emitLinkError())
    expect(result.current.linkError).toBe(true)

    act(() => emit(SESSION_A))
    expect(result.current.linkError).toBe(false)
  })

  it('signOut vuelve a la sesión nula y aplica la base anónima aunque el proveedor no emita el evento', async () => {
    const { repo, emit } = makeFakeAuthRepo()
    const apply = vi.fn()
    const { Wrapper } = wrapperFor(repo, apply)
    const { result } = renderHook(() => useAuth(), { wrapper: Wrapper })
    await waitFor(() => expect(repo.getSession).toHaveBeenCalled())
    act(() => emit(SESSION_A))
    expect(apply).toHaveBeenLastCalledWith(SESSION_A)

    await act(async () => {
      await result.current.signOut()
    })
    expect(repo.signOut).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenLastCalledWith(null)
    expect(result.current.session).toBeNull()
  })
})
