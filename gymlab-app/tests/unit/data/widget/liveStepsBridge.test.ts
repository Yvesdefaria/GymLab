// Propósito: Puente del widget en vivo.
// Cubre: F135.5 (S7)
// F135.5 (S7): puente del widget en vivo. El plugin nativo solo existe en Android; en
// web/iOS el puente responde "no disponible" sin tocar el plugin. El contrato nativo
// resuelve siempre { enabled, permission, sensor, running }; error:'transitions' es un
// error legado que el puente sigue aceptando por tolerancia (el nativo ya no lo produce).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getStatusSpy,
  getPermissionStateSpy,
  requestSpy,
  enableSpy,
  disableSpy,
  clearDataSpy,
  setLanguageSpy,
  getPlatformSpy,
  registerPluginSpy,
} = vi.hoisted(() => {
  const plugin = {
    getStatus: vi.fn(),
    getPermissionState: vi.fn(),
    requestPermission: vi.fn(),
    enable: vi.fn(),
    disable: vi.fn(),
    clearData: vi.fn(),
    setLanguage: vi.fn(),
  }
  return {
    getStatusSpy: plugin.getStatus,
    getPermissionStateSpy: plugin.getPermissionState,
    requestSpy: plugin.requestPermission,
    enableSpy: plugin.enable,
    disableSpy: plugin.disable,
    clearDataSpy: plugin.clearData,
    setLanguageSpy: plugin.setLanguage,
    getPlatformSpy: vi.fn(() => 'android'),
    registerPluginSpy: vi.fn(() => plugin),
  }
})

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: getPlatformSpy },
  registerPlugin: registerPluginSpy,
}))

import {
  enableLiveSteps,
  disableLiveSteps,
  clearLiveStepsData,
  getLiveStepsStatus,
  getLiveStepsPermissionState,
  requestLiveStepsPermission,
  setLiveStepsLanguage,
  LIVE_STEPS_UNAVAILABLE,
} from '@/data/liveStepsBridge'

const OFF = { enabled: false, permission: true, sensor: true, running: false }
const ON = { enabled: true, permission: true, sensor: true, running: true }

describe('registro del plugin nativo', () => {
  it("registra el plugin con el nombre exacto 'GymLabLiveSteps'", async () => {
    getPlatformSpy.mockReturnValue('android')
    registerPluginSpy.mockClear()
    vi.resetModules()

    const fresh = await import('@/data/liveStepsBridge')
    getStatusSpy.mockResolvedValue(OFF)
    await fresh.getLiveStepsStatus()

    expect(registerPluginSpy).toHaveBeenCalledWith('GymLabLiveSteps')
  })
})

describe('fuera de Android no hay widget en vivo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('en web responde no disponible sin llamar al plugin', async () => {
    getPlatformSpy.mockReturnValue('web')

    await expect(getLiveStepsStatus()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
    await expect(requestLiveStepsPermission()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
    await expect(enableLiveSteps()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
    await expect(disableLiveSteps()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
    await expect(clearLiveStepsData()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)

    expect(getStatusSpy).not.toHaveBeenCalled()
    expect(requestSpy).not.toHaveBeenCalled()
    expect(enableSpy).not.toHaveBeenCalled()
    expect(disableSpy).not.toHaveBeenCalled()
    expect(clearDataSpy).not.toHaveBeenCalled()
  })

  it('en iOS tampoco llama al plugin', async () => {
    getPlatformSpy.mockReturnValue('ios')

    await expect(getLiveStepsStatus()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
    await expect(enableLiveSteps()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
    await expect(clearLiveStepsData()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)

    expect(getStatusSpy).not.toHaveBeenCalled()
    expect(enableSpy).not.toHaveBeenCalled()
    expect(clearDataSpy).not.toHaveBeenCalled()
  })
})

describe('estado normalizado', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getPlatformSpy.mockReturnValue('android')
  })

  it('agrega available:true y error:null al estado nativo', async () => {
    getStatusSpy.mockResolvedValue(ON)

    await expect(getLiveStepsStatus()).resolves.toEqual({
      available: true,
      enabled: true,
      permission: true,
      sensor: true,
      running: true,
      error: null,
    })
  })

  it("tolera y conserva el error legado 'transitions' (el nativo ya no lo produce)", async () => {
    getStatusSpy.mockResolvedValue({ ...OFF, error: 'transitions' })

    await expect(getLiveStepsStatus()).resolves.toEqual({
      available: true,
      enabled: false,
      permission: true,
      sensor: true,
      running: false,
      error: 'transitions',
    })
  })

  it('descarta un error desconocido (no inventa estados)', async () => {
    getStatusSpy.mockResolvedValue({ ...OFF, error: 'boom' })

    await expect(getLiveStepsStatus()).resolves.toMatchObject({ error: null })
  })

  it('campos ausentes o no booleanos quedan en false, nunca undefined', async () => {
    getStatusSpy.mockResolvedValue({})

    await expect(getLiveStepsStatus()).resolves.toEqual({
      available: true,
      enabled: false,
      permission: false,
      sensor: false,
      running: false,
      error: null,
    })
  })

  it('un fallo del plugin devuelve no disponible sin propagar', async () => {
    getStatusSpy.mockRejectedValue(new Error('plugin missing'))
    enableSpy.mockRejectedValue(new Error('plugin missing'))

    await expect(getLiveStepsStatus()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
    await expect(enableLiveSteps()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
  })
})

describe('acciones', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getPlatformSpy.mockReturnValue('android')
  })

  it('requestPermission delega en el plugin y devuelve el estado normalizado', async () => {
    requestSpy.mockResolvedValue(ON)

    await expect(requestLiveStepsPermission()).resolves.toMatchObject({
      available: true,
      permission: true,
    })
    expect(requestSpy).toHaveBeenCalledTimes(1)
  })

  it('enable delega y devuelve el estado encendido', async () => {
    enableSpy.mockResolvedValue(ON)

    await expect(enableLiveSteps()).resolves.toMatchObject({ enabled: true, running: true })
    expect(enableSpy).toHaveBeenCalledTimes(1)
  })

  it("enable tolera el error legado 'transitions' y queda apagado", async () => {
    enableSpy.mockResolvedValue({ ...OFF, error: 'transitions' })

    await expect(enableLiveSteps()).resolves.toMatchObject({
      enabled: false,
      error: 'transitions',
    })
  })

  it('disable delega y devuelve el estado apagado', async () => {
    disableSpy.mockResolvedValue(OFF)

    await expect(disableLiveSteps()).resolves.toMatchObject({ enabled: false })
    expect(disableSpy).toHaveBeenCalledTimes(1)
  })

  it('clearData delega y devuelve el estado apagado normalizado', async () => {
    clearDataSpy.mockResolvedValue(OFF)

    await expect(clearLiveStepsData()).resolves.toEqual({
      available: true,
      enabled: false,
      permission: true,
      sensor: true,
      running: false,
      error: null,
    })
    expect(clearDataSpy).toHaveBeenCalledTimes(1)
  })

  it('clearData con fallo del plugin no propaga', async () => {
    clearDataSpy.mockRejectedValue(new Error('plugin missing'))

    await expect(clearLiveStepsData()).resolves.toEqual(LIVE_STEPS_UNAVAILABLE)
  })
})

describe('estado del permiso de actividad (F135.10, S11)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getPlatformSpy.mockReturnValue('android')
  })

  it.each(['granted', 'prompt', 'prompt-with-rationale', 'denied'] as const)(
    'en Android devuelve el estado %s del plugin',
    async (state) => {
      getPermissionStateSpy.mockResolvedValue({ state })

      await expect(getLiveStepsPermissionState()).resolves.toBe(state)
      expect(getPermissionStateSpy).toHaveBeenCalledTimes(1)
    },
  )

  it('en web e iOS responde unavailable sin llamar al plugin', async () => {
    getPlatformSpy.mockReturnValue('web')
    await expect(getLiveStepsPermissionState()).resolves.toBe('unavailable')
    getPlatformSpy.mockReturnValue('ios')
    await expect(getLiveStepsPermissionState()).resolves.toBe('unavailable')

    expect(getPermissionStateSpy).not.toHaveBeenCalled()
  })

  it('un estado ausente o desconocido queda en unavailable', async () => {
    getPermissionStateSpy.mockResolvedValue({ state: 'raro' })
    await expect(getLiveStepsPermissionState()).resolves.toBe('unavailable')
    getPermissionStateSpy.mockResolvedValue({})
    await expect(getLiveStepsPermissionState()).resolves.toBe('unavailable')
  })

  it('un fallo del plugin devuelve unavailable sin propagar', async () => {
    getPermissionStateSpy.mockRejectedValue(new Error('plugin missing'))

    await expect(getLiveStepsPermissionState()).resolves.toBe('unavailable')
  })
})

describe('idioma de la notificación (F135.4, S5)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getPlatformSpy.mockReturnValue('android')
  })

  it('en Android manda el idioma al plugin', async () => {
    setLanguageSpy.mockResolvedValue(undefined)

    await setLiveStepsLanguage('en')

    expect(setLanguageSpy).toHaveBeenCalledTimes(1)
    expect(setLanguageSpy).toHaveBeenCalledWith({ lang: 'en' })
  })

  it('en web e iOS no llama al plugin', async () => {
    getPlatformSpy.mockReturnValue('web')
    await setLiveStepsLanguage('es')
    getPlatformSpy.mockReturnValue('ios')
    await setLiveStepsLanguage('en')

    expect(setLanguageSpy).not.toHaveBeenCalled()
  })

  it('un fallo del plugin no propaga (fire-and-forget)', async () => {
    setLanguageSpy.mockRejectedValue(new Error('plugin missing'))

    await expect(setLiveStepsLanguage('es')).resolves.toBeUndefined()
  })
})
