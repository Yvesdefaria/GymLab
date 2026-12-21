// @vitest-environment jsdom
// Propósito: Cuarta fila de Ajustes › Permisos, «Widget en vivo», solo en Android.
// Cubre: F135.5 (S7)
// F135.5 (S7): cuarta fila de Ajustes › Permisos, «Widget en vivo», solo en Android.
// Estados y textos aprobados (es, «tú») + aviso de batería solo para Realme/OPPO/Xiaomi
// con el widget activo. El aviso y su botón usan el plugin GymLabSettings real (mockeado
// a nivel de `@capacitor/core`), así que también se cubre `appSettings.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@/i18n'
import type { LiveStepsStatus } from '@/data/liveStepsBridge'
import { en } from '@/i18n/locales/en'

const { platform, settingsPlugin, live, backgroundState, healthState } = vi.hoisted(() => {
  const settingsPlugin = {
    openNotificationSettings: vi.fn(async () => undefined),
    setTelemetryConsent: vi.fn(async () => undefined),
    getManufacturer: vi.fn(async () => ({ manufacturer: 'realme' })),
    openBatterySettings: vi.fn(async () => ({ opened: true })),
    isIgnoringBatteryOptimizations: vi.fn(async () => ({ ignoring: false })),
  }
  return {
    platform: { value: 'android' as string },
    settingsPlugin,
    live: {
      status: {} as LiveStepsStatus,
      activate: vi.fn(async () => undefined),
      deactivate: vi.fn(async () => undefined),
    },
    backgroundState: {
      value: { granted: true, available: true, prompt: 'ask', asking: false },
    },
    healthState: { value: 'granted' as 'granted' | 'denied' | 'unavailable' | 'error' | 'idle' | 'syncing' },
  }
})

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => settingsPlugin,
}))

vi.mock('@/platform', async () => {
  const { capabilitiesFor } = await import('@/platform/capabilities')
  return {
    capabilities: () => capabilitiesFor(platform.value as 'android' | 'ios' | 'web'),
    isNative: () => platform.value !== 'web',
    platformName: () => platform.value,
  }
})

vi.mock('@/hooks/useLiveSteps', () => ({
  useLiveSteps: () => ({
    ...live.status,
    working: false,
    activate: live.activate,
    deactivate: live.deactivate,
    refresh: vi.fn(async () => undefined),
  }),
}))

vi.mock('@/hooks/useHealthBackgroundPermission', () => ({
  useHealthBackgroundPermission: () => ({
    ...backgroundState.value,
    request: vi.fn(async () => backgroundState.value),
    updatePrompt: vi.fn(async () => undefined),
    refresh: vi.fn(async () => undefined),
  }),
}))

vi.mock('@/hooks/useNotifications', () => ({
  useNotifications: () => ({
    permission: 'granted',
    isSupported: true,
    requestPermission: vi.fn(async () => true),
    refreshPermission: vi.fn(async () => 'granted'),
  }),
}))

vi.mock('@/data/steps/stepsService', () => ({
  stepsService: {
    subscribeHealth: () => () => undefined,
    getHealthStatus: () => healthState.value,
    connectHealth: vi.fn(async () => undefined),
  },
}))

import { PermissionsSection } from '@/components/settings/PermissionsSection'

const status = (overrides: Partial<LiveStepsStatus> = {}): LiveStepsStatus => ({
  available: true,
  enabled: false,
  permission: true,
  sensor: true,
  running: false,
  error: null,
  ...overrides,
})

const flush = () =>
  act(async () => {
    await Promise.resolve()
  })

beforeEach(() => {
  vi.clearAllMocks()
  platform.value = 'android'
  healthState.value = 'granted'
  backgroundState.value = { granted: true, available: true, prompt: 'ask', asking: false }
  live.status = status()
  live.activate.mockResolvedValue(undefined)
  live.deactivate.mockResolvedValue(undefined)
  settingsPlugin.getManufacturer.mockResolvedValue({ manufacturer: 'realme' })
  settingsPlugin.openBatterySettings.mockResolvedValue({ opened: true })
  settingsPlugin.isIgnoringBatteryOptimizations.mockResolvedValue({ ignoring: false })
})

afterEach(cleanup)

describe('PermissionsSection — filas que ya existían', () => {
  it('conserva salud, lectura en segundo plano con su toggle y notificaciones', () => {
    backgroundState.value = { granted: false, available: true, prompt: 'ask', asking: false }

    render(<PermissionsSection />)

    expect(screen.getByText('Salud (Health Connect)')).toBeTruthy()
    expect(screen.getByText('Widget sin abrir la app')).toBeTruthy()
    expect(screen.getByText('Notificaciones')).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'No volver a preguntar' })).toBeTruthy()
  })
})

describe('PermissionsSection — fila «Widget en vivo»', () => {
  it('es la cuarta fila (va después de notificaciones)', () => {
    render(<PermissionsSection />)

    const notif = screen.getByText('Notificaciones')
    const liveTitle = screen.getByText('Widget en vivo')
    expect(
      notif.compareDocumentPosition(liveTitle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
  it('sin Health Connect conectado pide conectarlo y no ofrece botón', async () => {
    healthState.value = 'denied'
    live.status = status({ enabled: false })

    render(<PermissionsSection />)

    expect(screen.getByText('Widget en vivo')).toBeTruthy()
    expect(screen.getByText('Requiere conectar Health Connect.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Activar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Desactivar' })).toBeNull()
  })

  it('sin Health Connect conectado pero con el widget aún encendido permite desactivarlo', () => {
    healthState.value = 'denied'
    live.status = status({ enabled: true, running: true })

    render(<PermissionsSection />)

    expect(screen.getByText('Requiere conectar Health Connect.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Activar' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }))
    expect(live.deactivate).toHaveBeenCalledTimes(1)
  })

  it('sin sensor de pasos lo dice y no ofrece botón', () => {
    live.status = status({ sensor: false })

    render(<PermissionsSection />)

    expect(screen.getByText('Este teléfono no tiene sensor de pasos.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Activar' })).toBeNull()
  })

  it('sin permiso de actividad física ofrece «Activar» y lo pide al tocarlo', async () => {
    live.status = status({ permission: false })

    render(<PermissionsSection />)

    expect(screen.getByText('Necesita el permiso de actividad física.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }))
    expect(live.activate).toHaveBeenCalledTimes(1)
  })

  it('activo muestra el texto en vivo y «Desactivar» apaga', async () => {
    live.status = status({ enabled: true, running: true })

    render(<PermissionsSection />)

    expect(screen.getByText('Activo: el widget se actualiza al momento.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }))
    expect(live.deactivate).toHaveBeenCalledTimes(1)
  })

  it('apagado explica el refresco de 15–30 min y ofrece «Activar»', async () => {
    live.status = status({ enabled: false })

    render(<PermissionsSection />)

    expect(screen.getByText('Apagado: el widget se actualiza cada 15–30 min.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }))
    expect(live.activate).toHaveBeenCalledTimes(1)
  })

  it("tolera el error legado 'transitions' y queda apagado, sin texto nuevo", async () => {
    live.status = status({ enabled: false, error: 'transitions' })

    render(<PermissionsSection />)

    expect(screen.getByText('Apagado: el widget se actualiza cada 15–30 min.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Activar' })).toBeTruthy()
  })

  it('no aparece fuera de Android', () => {
    platform.value = 'ios'

    render(<PermissionsSection />)

    expect(screen.queryByText('Widget en vivo')).toBeNull()
  })
})

describe('PermissionsSection — aviso de batería', () => {
  it('con el widget activo en un Realme avisa y abre los ajustes de batería', async () => {
    settingsPlugin.getManufacturer.mockResolvedValue({ manufacturer: 'realme' })
    live.status = status({ enabled: true, running: true })

    render(<PermissionsSection />)
    const open = await screen.findByRole('button', { name: 'Abrir ajustes de batería' })

    expect(
      screen.getByText(
        'Para que el widget vuelva solo si el teléfono cierra GymLab, pon su uso de batería en «Sin restricciones».',
      ),
    ).toBeTruthy()

    fireEvent.click(open)
    await act(async () => {
      await Promise.resolve()
    })
    expect(settingsPlugin.openBatterySettings).toHaveBeenCalledTimes(1)
  })

  it.each(['OPPO', 'Xiaomi'])('también avisa en %s (sin importar mayúsculas)', async (brand) => {
    settingsPlugin.getManufacturer.mockResolvedValue({ manufacturer: brand })
    live.status = status({ enabled: true })

    render(<PermissionsSection />)

    expect(await screen.findByText(/«Sin restricciones»/)).toBeTruthy()
  })

  it('no avisa en otros fabricantes', async () => {
    settingsPlugin.getManufacturer.mockResolvedValue({ manufacturer: 'samsung' })
    live.status = status({ enabled: true })

    render(<PermissionsSection />)
    await flush()

    expect(screen.queryByText(/«Sin restricciones»/)).toBeNull()
  })

  it('no avisa si la app ya está en «Sin restricciones»', async () => {
    settingsPlugin.getManufacturer.mockResolvedValue({ manufacturer: 'realme' })
    settingsPlugin.isIgnoringBatteryOptimizations.mockResolvedValue({ ignoring: true })
    live.status = status({ enabled: true })

    render(<PermissionsSection />)
    await flush()

    expect(screen.queryByText(/«Sin restricciones»/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir ajustes de batería' })).toBeNull()
  })

  it('no muestra el aviso mientras la exención aún no se leyó (sin parpadeo)', async () => {
    settingsPlugin.getManufacturer.mockResolvedValue({ manufacturer: 'realme' })
    let resolveExemption!: (value: { ignoring: boolean }) => void
    settingsPlugin.isIgnoringBatteryOptimizations.mockReturnValue(
      new Promise((resolve) => {
        resolveExemption = resolve
      }),
    )
    live.status = status({ enabled: true })

    render(<PermissionsSection />)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.queryByText(/«Sin restricciones»/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir ajustes de batería' })).toBeNull()

    await act(async () => {
      resolveExemption({ ignoring: true })
      await Promise.resolve()
    })
    await flush()

    expect(screen.queryByText(/«Sin restricciones»/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir ajustes de batería' })).toBeNull()
  })

  it('al volver de los ajustes con la app ya exenta, el aviso desaparece', async () => {
    settingsPlugin.getManufacturer.mockResolvedValue({ manufacturer: 'realme' })
    settingsPlugin.isIgnoringBatteryOptimizations.mockResolvedValue({ ignoring: false })
    live.status = status({ enabled: true })

    render(<PermissionsSection />)
    expect(await screen.findByText(/«Sin restricciones»/)).toBeTruthy()

    settingsPlugin.isIgnoringBatteryOptimizations.mockResolvedValue({ ignoring: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
    })
    await flush()

    expect(screen.queryByText(/«Sin restricciones»/)).toBeNull()
  })

  it('si no se puede leer la exención, avisa igual (como antes)', async () => {
    settingsPlugin.getManufacturer.mockResolvedValue({ manufacturer: 'realme' })
    settingsPlugin.isIgnoringBatteryOptimizations.mockRejectedValue(new Error('not implemented'))
    live.status = status({ enabled: true })

    render(<PermissionsSection />)

    expect(await screen.findByText(/«Sin restricciones»/)).toBeTruthy()
  })

  it('no avisa con el widget apagado aunque el fabricante sea Realme', async () => {
    live.status = status({ enabled: false })

    render(<PermissionsSection />)
    await flush()

    expect(screen.queryByText(/«Sin restricciones»/)).toBeNull()
  })
})

describe('textos aprobados en inglés', () => {
  it('el bundle EN usa la copia aprobada del widget en vivo', () => {
    expect(en.ajustes.widgetEnVivo).toBe('Live widget')
    expect(en.ajustes.widgetEnVivoActivo).toBe('On: the widget updates right away.')
    expect(en.ajustes.widgetEnVivoApagado).toBe('Off: the widget updates every 15–30 min.')
    expect(en.ajustes.widgetEnVivoSinPermiso).toBe('Needs the physical activity permission.')
    expect(en.ajustes.widgetEnVivoRequiereSalud).toBe('Requires connecting Health Connect.')
    expect(en.ajustes.widgetEnVivoSinSensor).toBe('This phone has no step sensor.')
    expect(en.ajustes.widgetEnVivoActivar).toBe('Turn on')
    expect(en.ajustes.widgetEnVivoDesactivar).toBe('Turn off')
    expect(en.ajustes.widgetEnVivoBateria).toBe(
      "So the widget comes back on its own if your phone closes GymLab, set its battery usage to “Unrestricted”.",
    )
    expect(en.ajustes.widgetEnVivoBateriaAbrir).toBe('Open battery settings')
  })
})
