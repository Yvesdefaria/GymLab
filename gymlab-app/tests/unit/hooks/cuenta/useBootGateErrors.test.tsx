// @vitest-environment jsdom
// Propósito: La puerta falla abierto ante errores del resolvedor (Dexie/cohorte): sin sesión no bloquea con login y con sesión conserva la cuenta; tampoco bloquea con auth no configurada.
// Cubre: F149.1 T1 (S2–S4, A4) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/useBootGateErrors.test.tsx
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/hooks/AuthProvider'
import { useBootGate } from '@/hooks/useBootGate'
import { AuthError } from '@/domain/auth'
import { logger } from '@/lib/logger'
import { makeFakeAuthRepo, SESSION_A } from '../../../helpers/cuenta/fakeAuthRepo'

const wrapperFor = (repo: ReturnType<typeof makeFakeAuthRepo>['repo']) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <AuthProvider repo={repo}>{children}</AuthProvider>
  )
  return Wrapper
}

const failingDeps = {
  ensureDbOpen: async () => {
    throw new Error('dexie caído')
  },
}

describe('useBootGate ante errores (F149.1)', () => {
  it('si el resolvedor falla sin sesión, falla abierto a app-anonymous y registra el error', async () => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {})
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => null) })
    const { result } = renderHook(() => useBootGate(failingDeps), {
      wrapper: wrapperFor(repo),
    })

    await waitFor(() => expect(result.current?.outcome).toBe('app-anonymous'))
    expect(errorSpy).toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it('si el resolvedor falla con sesión presente, conserva app-account', async () => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {})
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const { result } = renderHook(() => useBootGate(failingDeps), {
      wrapper: wrapperFor(repo),
    })

    await waitFor(() => expect(result.current?.outcome).toBe('app-account'))
    errorSpy.mockRestore()
  })

  it('con auth not-configured (subscribe lanza) y resolvedor sano, decide app-anonymous', async () => {
    const { repo } = makeFakeAuthRepo({
      onSessionChange: vi.fn(() => {
        throw new AuthError('not-configured')
      }),
    })
    const deps = {
      ensureDbOpen: async () => {},
      resolveAppVersion: async () => '1.0.0',
      decideCohort: async () => ({
        cohort: 'new' as const,
        decidedAt: '2027-01-15T10:00:00.000Z',
        appVersion: '1.0.0',
      }),
      readSnapshot: async () => ({
        userRowCounts: {} as never,
        customRoutines: 0,
        activeProgram: false,
        supplements: 0,
        profile: null,
        userMetaKeys: [],
      }),
      readLegacyLinked: () => false,
      hasActiveWorkout: () => false,
    }
    const { result } = renderHook(() => useBootGate(deps), { wrapper: wrapperFor(repo) })

    await waitFor(() => expect(result.current?.outcome).toBe('app-anonymous'))
  })
})
