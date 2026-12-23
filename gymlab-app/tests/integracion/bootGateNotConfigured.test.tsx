// @vitest-environment jsdom
// Propósito: Sin auth configurada (falta de env / not-configured) la puerta falla abierto a la app anónima local y nunca muestra el muro de login con botones deshabilitados.
// Cubre: F149.1 T1 (A4, S2–S4) · Ejecutar: npx vitest run tests/integracion/bootGateNotConfigured.test.tsx
import 'fake-indexeddb/auto'
import type { ComponentType, ReactNode } from 'react'
import Dexie from 'dexie'
import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeFakeAuthRepo } from '../helpers/cuenta/fakeAuthRepo'
import { AuthError } from '@/domain/auth'

const memoryStorage = () => {
  const map = new Map<string, string>()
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

const setup = async () => {
  vi.resetModules()
  const storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
  const React = await import('react')
  const rtl = await import('@testing-library/react')
  const { i18n } = await import('@/i18n')
  const { es } = await import('@/i18n/locales/es')
  i18n.addResourceBundle('es', 'translation', es, true, true)
  await i18n.changeLanguage('es')
  const { AuthProvider } = await import('@/hooks/AuthProvider')
  const { BootGate } = await import('@/components/account/BootGate')
  return { React, rtl, AuthProvider, BootGate }
}

const renderGate = (
  React: typeof import('react'),
  rtl: typeof import('@testing-library/react'),
  AuthProvider: typeof import('@/hooks/AuthProvider').AuthProvider,
  BootGate: typeof import('@/components/account/BootGate').BootGate,
  repo: ReturnType<typeof makeFakeAuthRepo>['repo'],
) => {
  const AuthProviderCompat = AuthProvider as unknown as ComponentType<{
    repo: typeof repo
    apply: (session: unknown) => unknown
    children?: ReactNode
  }>
  const BootGateCompat = BootGate as unknown as ComponentType<{ children?: ReactNode }>
  rtl.render(
    React.createElement(
      AuthProviderCompat,
      { repo, apply: vi.fn() as never },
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
  if (await Dexie.exists('GymLabDB')) await Dexie.delete('GymLabDB')
})

describe('F149.1 · puerta sin auth configurada (A4)', () => {
  it('repo real sin variables de entorno (subscribe not-configured) falla abierto a la app local', async () => {
    const { React, rtl, AuthProvider, BootGate } = await setup()
    const { createSupabaseAuthRepository } = await import('@/data/repositories/authRepo')
    const repo = createSupabaseAuthRepository({ readEnv: () => ({}) })

    renderGate(React, rtl, AuthProvider, BootGate, repo)

    expect(await rtl.screen.findByTestId('app-content', {}, { timeout: 5000 })).toBeTruthy()
    expect(rtl.screen.queryByRole('heading', { name: 'Iniciar sesión' })).toBeNull()
    expect(rtl.screen.queryByLabelText('Correo electrónico')).toBeNull()
  })

  it('si getSession responde not-configured sin tronar la suscripción también falla abierto', async () => {
    const { React, rtl, AuthProvider, BootGate } = await setup()
    const { repo } = makeFakeAuthRepo({
      getSession: vi.fn(async () => {
        throw new AuthError('not-configured')
      }),
    })

    renderGate(React, rtl, AuthProvider, BootGate, repo)

    expect(await rtl.screen.findByTestId('app-content', {}, { timeout: 5000 })).toBeTruthy()
    expect(rtl.screen.queryByRole('heading', { name: 'Iniciar sesión' })).toBeNull()
    expect(rtl.screen.queryByLabelText('Correo electrónico')).toBeNull()
  })
})
