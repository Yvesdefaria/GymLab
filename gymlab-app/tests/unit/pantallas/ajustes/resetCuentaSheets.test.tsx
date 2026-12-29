// @vitest-environment jsdom
// Propósito: La UI del reset muestra el motivo cuando hay sesión (offline vs no disponible), pide una segunda confirmación con cancelar para otra cuenta sin subir, y sin cuentas no agrega diálogos nuevos.
// Cubre: F148.8 T1 (S2, S3, S4, S5 UI) · Ejecutar: npx vitest run tests/unit/pantallas/ajustes/resetCuentaSheets.test.tsx
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@/i18n'

const hook = vi.hoisted(() => ({
  state: {
    busy: false,
    error: false,
    blockedReason: null as string | null,
    needsOtherAccountsConfirm: false,
    hasPendingWipe: false,
    run: vi.fn(async () => undefined),
    clearError: vi.fn(),
    cancelOtherAccounts: vi.fn(),
  },
}))

vi.mock('@/hooks/useFactoryReset', () => ({
  useFactoryReset: () => ({
    run: hook.state.run,
    busy: hook.state.busy,
    error: hook.state.error,
    blockedReason: hook.state.blockedReason,
    needsOtherAccountsConfirm: hook.state.needsOtherAccountsConfirm,
    hasPendingWipe: hook.state.hasPendingWipe,
    clearError: hook.state.clearError,
    cancelOtherAccounts: hook.state.cancelOtherAccounts,
  }),
}))
vi.mock('@/hooks/useDataMaintenance', () => ({
  useDataMaintenance: () => ({
    downloadBackup: vi.fn(async () => undefined),
    exportBackup: vi.fn(async () => ({})),
  }),
}))

import { DangerZoneSection } from '@/components/settings/DangerZoneSection'

const resetHook = () => {
  hook.state.busy = false
  hook.state.error = false
  hook.state.blockedReason = null
  hook.state.needsOtherAccountsConfirm = false
  hook.state.hasPendingWipe = false
  hook.state.run.mockClear()
  hook.state.clearError.mockClear()
  hook.state.cancelOtherAccounts.mockClear()
}

const openConfirm = () => {
  render(<DangerZoneSection />)
  fireEvent.click(screen.getByRole('button', { name: 'Resetear a estado de fábrica' }))
  fireEvent.click(screen.getByRole('button', { name: 'Continuar sin backup' }))
  return screen.getByRole('alertdialog')
}

afterEach(() => {
  cleanup()
  resetHook()
})

describe('DangerZoneSection · mensajes de sesión y segunda confirmación', () => {
  it('con sesión y subida no disponible muestra el mensaje de no disponible, distinto del de sin conexión', () => {
    resetHook()
    hook.state.blockedReason = 'upload-unavailable'
    openConfirm()
    expect(
      screen.getByText(
        'Con la sesión abierta, GymLab tiene que subir antes a la nube los datos que falten. Esa subida todavía no está disponible, así que no se borró nada.',
      ),
    ).toBeTruthy()
    cleanup()

    resetHook()
    hook.state.blockedReason = 'upload-offline'
    openConfirm()
    expect(
      screen.getByText(
        'Sin conexión: no se pueden subir a la nube los datos que faltan. No se borró nada; vuelve a intentarlo cuando tengas red.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/todavía no está disponible/)).toBeNull()
  })

  it('con datos sin subir de otra cuenta pide segunda confirmación y permite cancelar', () => {
    resetHook()
    hook.state.needsOtherAccountsConfirm = true
    render(<DangerZoneSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Resetear a estado de fábrica' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar sin backup' }))

    const other = screen.getByRole('alertdialog')
    expect(other.textContent).toContain('Datos sin subir de otra cuenta')
    expect(
      screen.getByText(
        'Hay datos sin subir de otra cuenta en este dispositivo. Si restableces ahora, se perderán. Inicia sesión con esa cuenta para subirlos primero o confirma otra vez para borrar todo.',
      ),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar y borrar' }))
    expect(hook.state.run).toHaveBeenCalledWith(true)

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(hook.state.cancelOtherAccounts).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('S5: sin cuentas no agrega diálogos ni avisos nuevos al flujo existente', () => {
    resetHook()
    const dialog = openConfirm()
    expect(dialog.textContent).not.toContain('Datos sin subir de otra cuenta')
    expect(dialog.textContent).not.toContain('Sin conexión')
    expect(dialog.textContent).not.toContain('todavía no está disponible')
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1)
  })
})

describe('restos de un reset anterior', () => {
  const text = 'Quedaron datos antiguos que no se pudieron borrar. GymLab lo vuelve a intentar cada vez que se abre.'

  it('avisa si algo no se pudo borrar', () => {
    hook.state.hasPendingWipe = true
    render(<DangerZoneSection />)
    expect(screen.getByRole('status').textContent).toBe(text)
  })

  it('sin restos no muestra nada', () => {
    render(<DangerZoneSection />)
    expect(screen.queryByText(text)).toBeNull()
  })
})
