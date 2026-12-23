// @vitest-environment jsdom
// Propósito: Integración de la puerta de arranque con AuthRepository fake y fake-indexeddb: sesión persistida sin red abre la base de la cuenta, sin sesión/new muestra solo el login, sin sesión/legacy abre la app, logout lleva al muro y decideOnce corre una sola vez después de abrir Dexie.
// Cubre: F149.1 T1 (S2–S5) · Ejecutar: npx vitest run tests/integracion/bootGate.test.tsx
import 'fake-indexeddb/auto'
import type { ComponentType, ReactNode } from 'react'
import Dexie from 'dexie'
import { act, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeFakeAuthRepo, SESSION_A } from '../helpers/cuenta/fakeAuthRepo'
import { STORAGE_KEYS } from '@/contracts/storage'
import { dbNameFor } from '@/domain/accountDb'

const memoryStorage = (initial: Record<string, string> = {}) => {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
    map,
  }
}

const setup = async (initialStorage: Record<string, string> = {}) => {
  vi.resetModules()
  const storage = memoryStorage(initialStorage)
  vi.stubGlobal('localStorage', storage)
  const React = await import('react')
  const rtl = await import('@testing-library/react')
  const { i18n } = await import('@/i18n')
  const { es } = await import('@/i18n/locales/es')
  i18n.addResourceBundle('es', 'translation', es, true, true)
  await i18n.changeLanguage('es')
  const { AuthProvider } = await import('@/hooks/AuthProvider')
  const { BootGate } = await import('@/components/account/BootGate')
  const { db } = await import('@/data/repositories/dexie/db')
  const { accountCohortRepo } = await import('@/data/repositories/dexie/accountCohortRepo')
  return { React, rtl, storage, AuthProvider, BootGate, db, accountCohortRepo }
}

const renderGate = (
  React: typeof import('react'),
  rtl: typeof import('@testing-library/react'),
  AuthProvider: typeof import('@/hooks/AuthProvider').AuthProvider,
  BootGate: typeof import('@/components/account/BootGate').BootGate,
  repo: ReturnType<typeof makeFakeAuthRepo>['repo'],
  apply: (session: unknown) => unknown = vi.fn(),
) => {
  const AuthProviderCompat = AuthProvider as unknown as ComponentType<{
    repo: typeof repo
    apply: (session: unknown) => unknown
    children?: ReactNode
  }>
  const BootGateCompat = BootGate as unknown as ComponentType<{
    children?: ReactNode
  }>
  rtl.render(
    React.createElement(
      AuthProviderCompat,
      { repo, apply: apply as never },
      React.createElement(
        BootGateCompat,
        null,
        React.createElement('div', { 'data-testid': 'app-content' }, 'app'),
      ),
    ),
  )
}

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
  for (const name of ['GymLabDB', dbNameFor(SESSION_A.userId)]) {
    if (await Dexie.exists(name)) await Dexie.delete(name)
  }
})

describe('F149.1 · puerta de arranque', () => {
  it('arranque sin red con sesión persistida abre la base de la cuenta y decide la cohorte una vez tras abrir Dexie', async () => {
    const { React, rtl, AuthProvider, BootGate, db, accountCohortRepo } = await setup({
      [STORAGE_KEYS.activeAccountId]: SESSION_A.userId,
    })
    const openedAtDecision: boolean[] = []
    const original = accountCohortRepo.decideOnce
    const decideSpy = vi
      .spyOn(accountCohortRepo, 'decideOnce')
      .mockImplementation((now, version) => {
        openedAtDecision.push(db.isOpen())
        return original(now, version)
      })
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const apply = vi.fn()

    renderGate(React, rtl, AuthProvider, BootGate, repo, apply)

    expect(await rtl.screen.findByTestId('app-content')).toBeTruthy()
    expect(rtl.screen.queryByRole('heading', { name: 'Iniciar sesión' })).toBeNull()
    expect(db.name).toBe(dbNameFor(SESSION_A.userId))
    expect(apply).toHaveBeenCalledWith(SESSION_A)
    expect(decideSpy).toHaveBeenCalledTimes(1)
    expect(openedAtDecision).toEqual([true])
    expect((await accountCohortRepo.getStored())?.cohort).toBe('new')
  })

  it('sin sesión y cohorte new muestra solo el login (sin rutas de la app)', async () => {
    const { React, rtl, AuthProvider, BootGate, accountCohortRepo } = await setup()
    const decideSpy = vi.spyOn(accountCohortRepo, 'decideOnce')
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => null) })

    renderGate(React, rtl, AuthProvider, BootGate, repo)

    expect(
      await rtl.screen.findByRole('heading', { name: 'Iniciar sesión' }, { timeout: 5000 }),
    ).toBeTruthy()
    expect(rtl.screen.getByLabelText('Correo electrónico')).toBeTruthy()
    expect(rtl.screen.queryByTestId('app-content')).toBeNull()
    expect(decideSpy).toHaveBeenCalledTimes(1)
    expect((await accountCohortRepo.getStored())?.cohort).toBe('new')
  })

  it('sin sesión con datos (cohorte legacy) abre la app', async () => {
    const { React, rtl, AuthProvider, BootGate, db, accountCohortRepo } = await setup()
    const decideSpy = vi.spyOn(accountCohortRepo, 'decideOnce')
    await db.open()
    await db.workouts.add({
      id: 1,
      startedAt: '2027-01-15T10:00:00.000Z',
      localDate: '2027-01-15',
    } as never)
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => null) })

    renderGate(React, rtl, AuthProvider, BootGate, repo)

    expect(await rtl.screen.findByTestId('app-content', {}, { timeout: 5000 })).toBeTruthy()
    expect(rtl.screen.queryByRole('heading', { name: 'Iniciar sesión' })).toBeNull()
    expect(decideSpy).toHaveBeenCalledTimes(1)
    expect((await accountCohortRepo.getStored())?.cohort).toBe('legacy')
  })

  it('offline con sesión persistida vencida se queda en la base de la cuenta sin recargar', async () => {
    const { React, rtl, storage, AuthProvider, BootGate, db } = await setup({
      [STORAGE_KEYS.activeAccountId]: SESSION_A.userId,
    })
    const { applySession } = await import('@/data/accountSession')
    const reload = vi.fn()
    const apply = (session: unknown) =>
      applySession(session as never, {
        currentAccountId: () => storage.map.get(STORAGE_KEYS.activeAccountId) ?? null,
        writeActiveAccountId: (id) => {
          if (id === null) storage.map.delete(STORAGE_KEYS.activeAccountId)
          else storage.map.set(STORAGE_KEYS.activeAccountId, id)
        },
        reload,
      })
    const expired = { ...SESSION_A, expiresAt: '2020-01-01T00:00:00.000Z' }
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => expired) })

    renderGate(React, rtl, AuthProvider, BootGate, repo, apply)

    expect(await rtl.screen.findByTestId('app-content')).toBeTruthy()
    expect(rtl.screen.queryByRole('heading', { name: 'Iniciar sesión' })).toBeNull()
    expect(reload).not.toHaveBeenCalled()
    expect(db.name).toBe(dbNameFor(SESSION_A.userId))
    expect(storage.map.get(STORAGE_KEYS.activeAccountId)).toBe(SESSION_A.userId)
  })

  it('logout de la cuenta lleva al muro de login sin volver a decidir la cohorte', async () => {
    const { React, rtl, AuthProvider, BootGate, accountCohortRepo } = await setup({
      [STORAGE_KEYS.activeAccountId]: SESSION_A.userId,
    })
    const decideSpy = vi.spyOn(accountCohortRepo, 'decideOnce')
    const { repo, emit } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const apply = vi.fn()

    renderGate(React, rtl, AuthProvider, BootGate, repo, apply)
    expect(await rtl.screen.findByTestId('app-content')).toBeTruthy()

    act(() => emit(null))

    expect(
      await rtl.screen.findByRole('heading', { name: 'Iniciar sesión' }, { timeout: 5000 }),
    ).toBeTruthy()
    expect(rtl.screen.queryByTestId('app-content')).toBeNull()
    expect(apply).toHaveBeenLastCalledWith(null)
    expect(decideSpy).toHaveBeenCalledTimes(1)
  })
})
