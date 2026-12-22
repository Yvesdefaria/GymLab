// @vitest-environment jsdom
// Propósito: Flujo de login/logout con AuthRepository fake y accountSession real (S6): la sesión abre GymLabDB__<userId>, el logout vuelve a la base anónima y no borra los datos de la cuenta.
// Cubre: F148.4 T2 (S3, S4, S6) · Ejecutar: npx vitest run tests/integracion/accountsLoginLogout.test.tsx
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applySession } from '@/data/accountSession'
import { dbNameFor } from '@/domain/accountDb'
import { AuthProvider } from '@/hooks/AuthProvider'
import { useAuth } from '@/hooks/authContext'
import { makeFakeAuthRepo, SESSION_A } from '../helpers/cuenta/fakeAuthRepo'

const ACCOUNT_DB = dbNameFor(SESSION_A.userId)

const makeDeps = () => {
  const values = new Map<string, string>()
  const reload = vi.fn()
  return {
    values,
    reload,
    deps: {
      currentAccountId: () => values.get('gymlab.activeAccountId') ?? null,
      writeActiveAccountId: (id: string | null) => {
        if (id === null) values.delete('gymlab.activeAccountId')
        else values.set('gymlab.activeAccountId', id)
      },
      reload,
    },
  }
}

afterEach(async () => {
  if (await Dexie.exists(ACCOUNT_DB)) await Dexie.delete(ACCOUNT_DB)
  vi.restoreAllMocks()
})

describe('F148.4 T2 · login/logout con fake de AuthRepository', () => {
  it('login abre la base de la cuenta, logout vuelve a la anónima sin borrar los datos', async () => {
    const { repo, emit } = makeFakeAuthRepo()
    const h = makeDeps()
    const apply = (session: Parameters<typeof applySession>[0]) => applySession(session, h.deps)
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider repo={repo} apply={apply}>
        {children}
      </AuthProvider>
    )
    const { result } = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(repo.onSessionChange).toHaveBeenCalled())
    h.reload.mockClear()

    // 1) Llega la sesión desde el proveedor: guarda el id y recarga con la base de la cuenta.
    act(() => emit(SESSION_A))
    expect(h.values.get('gymlab.activeAccountId')).toBe(SESSION_A.userId)
    expect(dbNameFor(h.values.get('gymlab.activeAccountId'))).toBe(ACCOUNT_DB)
    expect(h.reload).toHaveBeenCalledTimes(1)

    // La base de la cuenta tiene datos del usuario.
    const accountDb = new Dexie(ACCOUNT_DB)
    accountDb.version(1).stores({ meta: 'key' })
    await accountDb.open()
    await accountDb.table('meta').put({ key: 'dato', value: 'no-borrar' })
    accountDb.close()

    // 2) Logout: vuelve a la base anónima (sin id) y recarga.
    await act(async () => {
      await result.current.signOut()
    })
    expect(repo.signOut).toHaveBeenCalledTimes(1)
    expect(h.values.get('gymlab.activeAccountId')).toBeUndefined()
    expect(dbNameFor(h.values.get('gymlab.activeAccountId') ?? null)).toBe('GymLabDB')
    expect(h.reload).toHaveBeenCalledTimes(2)

    // 3) Los datos de la cuenta no se borraron.
    const reopened = new Dexie(ACCOUNT_DB)
    reopened.version(1).stores({ meta: 'key' })
    await reopened.open()
    expect(await reopened.table('meta').count()).toBe(1)
    expect(await reopened.table('meta').get('dato')).toEqual({ key: 'dato', value: 'no-borrar' })
    reopened.close()
  })
})
