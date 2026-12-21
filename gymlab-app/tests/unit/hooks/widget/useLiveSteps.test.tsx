// @vitest-environment jsdom
// Propósito: Estado del widget en vivo para Ajustes › Permisos.
// Cubre: F135.5 (S7)
// F135.5 (S7): estado del widget en vivo para Ajustes › Permisos. Carga el estado del
// puente nativo, lo re-consulta al volver a la app y expone activar (pide el permiso de
// actividad física solo si falta) y desactivar.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { LiveStepsStatus } from '@/data/liveStepsBridge'

const { getPlatformSpy, openAppDetailsSettingsSpy, bridge } = vi.hoisted(() => ({
  getPlatformSpy: vi.fn(() => 'android'),
  openAppDetailsSettingsSpy: vi.fn(),
  bridge: {
    LIVE_STEPS_UNAVAILABLE: {
      available: false,
      enabled: false,
      permission: false,
      sensor: false,
      running: false,
      error: null,
    },
    getLiveStepsStatus: vi.fn(),
    getLiveStepsPermissionState: vi.fn(),
    requestLiveStepsPermission: vi.fn(),
    enableLiveSteps: vi.fn(),
    disableLiveSteps: vi.fn(),
  },
}))

vi.mock('@/platform', () => ({
  capabilities: () => ({ liveSteps: getPlatformSpy() === 'android' }),
  platformName: () => getPlatformSpy(),
}))

vi.mock('@/data/appSettings', () => ({
  openAppDetailsSettings: openAppDetailsSettingsSpy,
}))

vi.mock('@/data/liveStepsBridge', () => bridge)

import { useLiveSteps } from '@/hooks/useLiveSteps'

const OFF: LiveStepsStatus = {
  available: true,
  enabled: false,
  permission: true,
  sensor: true,
  running: false,
  error: null,
}

const ON: LiveStepsStatus = { ...OFF, enabled: true, running: true }

const NO_PERMISSION: LiveStepsStatus = { ...OFF, permission: false }

const flush = () =>
  act(async () => {
    await Promise.resolve()
  })

const renderLive = async () => {
  const view = renderHook(() => useLiveSteps())
  await flush()
  return view
}

const setVisibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

beforeEach(() => {
  vi.clearAllMocks()
  getPlatformSpy.mockReturnValue('android')
  setVisibility('visible')
  bridge.getLiveStepsStatus.mockReset()
  bridge.getLiveStepsStatus.mockResolvedValue(OFF)
  bridge.getLiveStepsPermissionState.mockReset()
  bridge.getLiveStepsPermissionState.mockResolvedValue('prompt')
  openAppDetailsSettingsSpy.mockReset()
  openAppDetailsSettingsSpy.mockResolvedValue(true)
  bridge.requestLiveStepsPermission.mockReset()
  bridge.requestLiveStepsPermission.mockResolvedValue({ ...NO_PERMISSION, permission: true })
  bridge.enableLiveSteps.mockReset()
  bridge.enableLiveSteps.mockResolvedValue(ON)
  bridge.disableLiveSteps.mockReset()
  bridge.disableLiveSteps.mockResolvedValue(OFF)
})

afterEach(cleanup)

describe('useLiveSteps — carga y refresco', () => {
  it('carga el estado al montar', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(ON)

    const { result } = await renderLive()

    expect(bridge.getLiveStepsStatus).toHaveBeenCalledTimes(1)
    expect(result.current.available).toBe(true)
    expect(result.current.enabled).toBe(true)
    expect(result.current.sensor).toBe(true)
    expect(result.current.permission).toBe(true)
  })

  it('al volver a la app re-consulta el estado', async () => {
    await renderLive()

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(bridge.getLiveStepsStatus).toHaveBeenCalledTimes(2)
  })

  it('con la app en segundo plano no consulta', async () => {
    await renderLive()

    setVisibility('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(bridge.getLiveStepsStatus).toHaveBeenCalledTimes(1)
  })

  it('en web no escucha la vuelta a la app', async () => {
    getPlatformSpy.mockReturnValue('web')
    await renderLive()

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(bridge.getLiveStepsStatus).toHaveBeenCalledTimes(1)
  })
})

describe('useLiveSteps — activar', () => {
  it('sin permiso lo pide primero y después enciende', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(NO_PERMISSION)

    const { result } = await renderLive()
    await act(async () => {
      await result.current.activate()
    })

    expect(bridge.requestLiveStepsPermission).toHaveBeenCalledTimes(1)
    expect(bridge.enableLiveSteps).toHaveBeenCalledTimes(1)
    expect(
      bridge.requestLiveStepsPermission.mock.invocationCallOrder[0],
    ).toBeLessThan(bridge.enableLiveSteps.mock.invocationCallOrder[0])
    expect(result.current.enabled).toBe(true)
    expect(result.current.working).toBe(false)
  })

  it('con el permiso ya concedido no vuelve a preguntar', async () => {
    const { result } = await renderLive()
    await act(async () => {
      await result.current.activate()
    })

    expect(bridge.requestLiveStepsPermission).not.toHaveBeenCalled()
    expect(bridge.enableLiveSteps).toHaveBeenCalledTimes(1)
    expect(result.current.enabled).toBe(true)
  })

  it('si el permiso sigue denegado no enciende nada', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(NO_PERMISSION)
    bridge.requestLiveStepsPermission.mockResolvedValue(NO_PERMISSION)

    const { result } = await renderLive()
    await act(async () => {
      await result.current.activate()
    })

    expect(bridge.enableLiveSteps).not.toHaveBeenCalled()
    expect(result.current.enabled).toBe(false)
    expect(result.current.permission).toBe(false)
    expect(result.current.working).toBe(false)
  })

  it('si Play services rechaza las transiciones queda apagado', async () => {
    bridge.enableLiveSteps.mockResolvedValue({ ...OFF, error: 'transitions' })

    const { result } = await renderLive()
    await act(async () => {
      await result.current.activate()
    })

    expect(result.current.enabled).toBe(false)
    expect(result.current.error).toBe('transitions')
  })

  it('si el permiso ya estaba bloqueado abre ajustes sin pedir ni encender', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(NO_PERMISSION)
    bridge.getLiveStepsPermissionState.mockResolvedValue('denied')

    const { result } = await renderLive()
    await act(async () => {
      await result.current.activate()
    })

    expect(openAppDetailsSettingsSpy).toHaveBeenCalledTimes(1)
    expect(bridge.getLiveStepsPermissionState).toHaveBeenCalledTimes(1)
    expect(bridge.requestLiveStepsPermission).not.toHaveBeenCalled()
    expect(bridge.enableLiveSteps).not.toHaveBeenCalled()
    expect(result.current.permission).toBe(false)
    expect(result.current.working).toBe(false)
  })

  it('en la primera negativa (prompt) no abre ajustes', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(NO_PERMISSION)
    bridge.getLiveStepsPermissionState.mockResolvedValue('prompt')
    bridge.requestLiveStepsPermission.mockResolvedValue(NO_PERMISSION)

    const { result } = await renderLive()
    await act(async () => {
      await result.current.activate()
    })

    expect(openAppDetailsSettingsSpy).not.toHaveBeenCalled()
    expect(bridge.requestLiveStepsPermission).toHaveBeenCalledTimes(1)
    expect(
      bridge.getLiveStepsPermissionState.mock.invocationCallOrder[0],
    ).toBeLessThan(bridge.requestLiveStepsPermission.mock.invocationCallOrder[0])
    expect(bridge.enableLiveSteps).not.toHaveBeenCalled()
  })

  it('con prompt-with-rationale pide el permiso y no abre ajustes', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(NO_PERMISSION)
    bridge.getLiveStepsPermissionState.mockResolvedValue('prompt-with-rationale')
    bridge.requestLiveStepsPermission.mockResolvedValue(NO_PERMISSION)

    const { result } = await renderLive()
    await act(async () => {
      await result.current.activate()
    })

    expect(openAppDetailsSettingsSpy).not.toHaveBeenCalled()
    expect(bridge.requestLiveStepsPermission).toHaveBeenCalledTimes(1)
    expect(bridge.enableLiveSteps).not.toHaveBeenCalled()
  })

  it('con el permiso concedido enciende y no abre ajustes', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(OFF)
    bridge.getLiveStepsPermissionState.mockResolvedValue('granted')

    const { result } = await renderLive()
    await act(async () => {
      await result.current.activate()
    })

    expect(openAppDetailsSettingsSpy).not.toHaveBeenCalled()
    expect(bridge.requestLiveStepsPermission).not.toHaveBeenCalled()
    expect(bridge.enableLiveSteps).toHaveBeenCalledTimes(1)
    expect(result.current.enabled).toBe(true)
  })

  it('al montar nunca abre ajustes aunque el permiso esté bloqueado', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(NO_PERMISSION)
    bridge.getLiveStepsPermissionState.mockResolvedValue('denied')

    await renderLive()

    expect(openAppDetailsSettingsSpy).not.toHaveBeenCalled()
    expect(bridge.requestLiveStepsPermission).not.toHaveBeenCalled()
    expect(bridge.enableLiveSteps).not.toHaveBeenCalled()
  })
})

describe('useLiveSteps — desactivar', () => {
  it('apaga el widget en vivo y refleja el estado apagado', async () => {
    bridge.getLiveStepsStatus.mockResolvedValue(ON)

    const { result } = await renderLive()
    await act(async () => {
      await result.current.deactivate()
    })

    expect(bridge.disableLiveSteps).toHaveBeenCalledTimes(1)
    expect(result.current.enabled).toBe(false)
    expect(result.current.working).toBe(false)
  })
})
