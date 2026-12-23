// @vitest-environment jsdom
// Propósito: Con la sesión vencida, una escritura bloqueada durante un entreno activo no saca al usuario de la sesión: muestra un aviso breve en su lugar. Sin entreno activo lleva a «Más», y una escritura exenta del entreno en curso no avisa ni navega.
// Cubre: F149.2 T2 (S6) · Ejecutar: npx vitest run tests/unit/pantallas/cuenta/sessionReadOnlyBlockedToast.test.tsx
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { es } from '@/i18n/locales/es'
import { guardUserDataWrite, setReadOnlyReason } from '@/data/readOnlyGuard'
import { LegacyWindowHost } from '@/components/legacy/LegacyWindowHost'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

const DAY = 86_400_000
const BLOCKED_COPY = 'Solo lectura: esa acción no está disponible hasta reconectar tu sesión'

const renderHost = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<div data-testid="workout-screen">entreno</div>} />
        <Route path="/mas" element={<div data-testid="mas-screen">más</div>} />
        <Route
          path="/cuenta/iniciar-sesion"
          element={<div data-testid="login-screen">login</div>}
        />
      </Routes>
      <LegacyWindowHost />
    </MemoryRouter>,
  )

const expiresAt = () => new Date(Date.now() - DAY).toISOString()

const startWorkoutBeforeExpiry = () => {
  const expiry = expiresAt()
  const startedAt = new Date(Date.parse(expiry) - 3_600_000).toISOString()
  useActiveWorkoutStore.setState({ startedAt })
  setReadOnlyReason('session-expired', true, { expiresAt: expiry, activeWorkoutStartedAt: startedAt })
}

beforeEach(async () => {
  vi.clearAllMocks()
  useActiveWorkoutStore.getState().reset()
  setReadOnlyReason('session-expired', false)
  setReadOnlyReason('legacy-window', false)
  i18n.addResourceBundle('es', 'translation', es, true, true)
  await i18n.changeLanguage('es')
})

afterEach(async () => {
  cleanup()
  useActiveWorkoutStore.getState().reset()
  setReadOnlyReason('session-expired', false)
  setReadOnlyReason('legacy-window', false)
  await i18n.changeLanguage('es')
})

describe('escritura bloqueada por sesión vencida (S6/S7)', () => {
  it('durante un entreno activo no navega: muestra un aviso y sigue en la sesión', () => {
    startWorkoutBeforeExpiry()
    renderHost()
    expect(screen.getByTestId('workout-screen')).toBeTruthy()

    act(() => {
      expect(guardUserDataWrite('default')).toBe(false)
    })

    expect(screen.getByRole('status')).toBeTruthy()
    expect(screen.getByText(BLOCKED_COPY)).toBeTruthy()
    expect(screen.getByTestId('workout-screen')).toBeTruthy()
    expect(screen.queryByTestId('mas-screen')).toBeNull()
  })

  it('sin entreno activo la escritura bloqueada lleva a «Más» (donde vive «Reconectar»)', () => {
    setReadOnlyReason('session-expired', true, { expiresAt: expiresAt() })
    renderHost()

    act(() => {
      expect(guardUserDataWrite('default')).toBe(false)
    })

    expect(screen.getByTestId('mas-screen')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('la escritura exenta del entreno en curso no avisa ni navega', () => {
    startWorkoutBeforeExpiry()
    renderHost()

    act(() => {
      expect(guardUserDataWrite('workout')).toBe(true)
    })

    expect(screen.getByTestId('workout-screen')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByTestId('mas-screen')).toBeNull()
  })
})
