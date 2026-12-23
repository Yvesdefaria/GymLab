// @vitest-environment jsdom
// Propósito: La puerta de arranque con una sesión vencida sin red abre la base de la cuenta (app-account) en solo lectura, nunca el muro de login ni la base anónima.
// Cubre: F149.2 T2 (S6, S5) · Ejecutar: npx vitest run tests/integracion/sessionValidityBootGate.test.tsx
import 'fake-indexeddb/auto'
import type { ComponentType, ReactNode } from 'react'
import Dexie from 'dexie'
import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/contracts/storage'
import { dbNameFor } from '@/domain/accountDb'
import { makeFakeAuthRepo, SESSION_A } from '../helpers/cuenta/fakeAuthRepo'

const DAY = 86_400_000
const ACCOUNT_DB = dbNameFor(SESSION_A.userId)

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
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false })
  const React = await import('react')
  const rtl = await import('@testing-library/react')
  const { AuthProvider } = await import('@/hooks/AuthProvider')
  const { SessionValidityProvider } = await import('@/components/account/SessionValidityProvider')
  const { BootGate } = await import('@/components/account/BootGate')
  const { db } = await import('@/data/repositories/dexie/db')
  const { isUserDataReadOnly } = await import('@/data/readOnlyGuard')
  return {
    React,
    rtl,
    storage,
    AuthProvider,
    SessionValidityProvider,
    BootGate,
    db,
    isUserDataReadOnly,
  }
}

afterEach(async () => {
  cleanup()
  delete (window.navigator as unknown as { onLine?: unknown }).onLine
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
  for (const name of ['GymLabDB', ACCOUNT_DB]) {
    if (await Dexie.exists(name)) await Dexie.delete(name)
  }
})

describe('F149.2 · puerta de arranque con sesión vencida', () => {
  it('abre la base de la cuenta en solo lectura, nunca el muro de login ni la base anónima', async () => {
    const validatedKey = `${STORAGE_KEYS.sessionValidatedPrefix}${SESSION_A.userId}`
    const { React, rtl, AuthProvider, SessionValidityProvider, BootGate, db, isUserDataReadOnly } =
      await setup({
        [STORAGE_KEYS.activeAccountId]: SESSION_A.userId,
        [validatedKey]: new Date(Date.now() - 40 * DAY).toISOString(),
      })
    const { repo } = makeFakeAuthRepo({ getSession: vi.fn(async () => SESSION_A) })
    const Auth = AuthProvider as unknown as ComponentType<{
      repo: typeof repo
      apply: (session: unknown) => unknown
      children?: ReactNode
    }>
    const Validity = SessionValidityProvider as unknown as ComponentType<{ children?: ReactNode }>
    const Gate = BootGate as unknown as ComponentType<{ children?: ReactNode }>

    rtl.render(
      React.createElement(
        Auth,
        { repo, apply: vi.fn() as never },
        React.createElement(
          Validity,
          null,
          React.createElement(
            Gate,
            null,
            React.createElement('div', { 'data-testid': 'app-content' }, 'app'),
          ),
        ),
      ),
    )

    expect(await rtl.screen.findByTestId('app-content')).toBeTruthy()
    expect(rtl.screen.queryByRole('heading', { name: 'Iniciar sesión' })).toBeNull()
    expect(rtl.screen.queryByLabelText('Correo electrónico')).toBeNull()
    expect(db.name).toBe(ACCOUNT_DB)
    expect(db.isOpen()).toBe(true)
    await rtl.waitFor(() => expect(isUserDataReadOnly()).toBe(true))
  })
})
