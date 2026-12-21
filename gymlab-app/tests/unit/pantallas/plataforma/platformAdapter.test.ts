// Propósito: La matriz de capacidades y los chequeos de plataforma del adaptador reflejan web, Android e iOS sin tocar plugins reales.
// Cubre: Fase 160 Ola 2 T2 (S3, S4)
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { platformState } = vi.hoisted(() => ({ platformState: { value: 'web' } }))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => platformState.value,
    isNativePlatform: () => platformState.value !== 'web',
  },
}))

const { capabilities, capabilitiesFor, isNative, platformName } = await import('@/platform')

const WEB = {
  serviceWorker: true,
  nativeShare: false,
  nativeFilesystem: false,
  webShare: true,
  webDownload: true,
  camera: false,
  gallery: false,
  localNotifications: false,
  health: false,
  healthBackground: false,
  haptics: false,
  gps: true,
  appLifecycle: false,
  backButton: false,
  widget: false,
  liveSteps: false,
  systemSettings: false,
  widgetDeepLink: false,
}

const ANDROID = {
  serviceWorker: false,
  nativeShare: true,
  nativeFilesystem: true,
  webShare: false,
  webDownload: false,
  camera: true,
  gallery: true,
  localNotifications: true,
  health: true,
  healthBackground: true,
  haptics: true,
  gps: false,
  appLifecycle: true,
  backButton: true,
  widget: true,
  liveSteps: true,
  systemSettings: true,
  widgetDeepLink: true,
}

const IOS = {
  ...ANDROID,
  healthBackground: false,
  widget: false,
  liveSteps: false,
  systemSettings: false,
  widgetDeepLink: false,
}

describe('capabilitiesFor — matriz pura', () => {
  it('en web habilita las ramas web y ninguna nativa', () => {
    expect(capabilitiesFor('web')).toEqual(WEB)
  })

  it('en Android habilita todas las ramas nativas y las exclusivas de Android', () => {
    expect(capabilitiesFor('android')).toEqual(ANDROID)
  })

  it('en iOS habilita las ramas nativas y degrada las exclusivas de Android', () => {
    expect(capabilitiesFor('ios')).toEqual(IOS)
  })
})

describe('adaptador sobre Capacitor mockeado', () => {
  beforeEach(() => {
    platformState.value = 'web'
  })

  it('en web expone plataforma web, no nativo y la matriz web', () => {
    expect(platformName()).toBe('web')
    expect(isNative()).toBe(false)
    expect(capabilities()).toEqual(WEB)
    expect(capabilities()).toEqual(capabilitiesFor('web'))
  })

  it('en Android expone plataforma Android, nativo y la matriz Android', () => {
    platformState.value = 'android'

    expect(platformName()).toBe('android')
    expect(isNative()).toBe(true)
    expect(capabilities()).toEqual(ANDROID)
  })

  it('en iOS expone plataforma iOS, nativo y la matriz iOS', () => {
    platformState.value = 'ios'

    expect(platformName()).toBe('ios')
    expect(isNative()).toBe(true)
    expect(capabilities()).toEqual(IOS)
  })
})
