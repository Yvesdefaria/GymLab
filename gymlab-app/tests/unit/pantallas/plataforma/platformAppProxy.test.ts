// Propósito: los wrappers de App del adaptador de plataforma nunca devuelven el proxy de Capacitor desde una función async (el runtime llamaría a .then y Capacitor lanza «App.then() is not implemented»).
// Cubre: Fase 160 Ola 2 T6 (regresión del adaptador platform/)
import { describe, expect, it, vi } from 'vitest'

// Capacitor expone los plugins como Proxy: cualquier método no implementado (incluido
// `then`) lanza. Este mock reproduce ese comportamiento.
const appProxy = new Proxy(
  {
    getInfo: async () => ({ version: '1.2.3' }),
    getLaunchUrl: async () => ({ url: 'com.gymlab.app://pasos' }),
    addListener: async () => ({ remove: async () => undefined }),
    exitApp: async () => undefined,
  } as Record<string, unknown>,
  {
    get(target, prop) {
      if (prop === 'then') throw new Error('"App.then()" is not implemented on web')
      return target[prop as string]
    },
  },
)
vi.mock('@capacitor/app', () => ({ App: appProxy }))

describe('platform/ — wrappers de App con el proxy de Capacitor', () => {
  it('getAppInfo, getLaunchUrl, listeners y exitApp no disparan App.then()', async () => {
    const platform = await import('@/platform')
    await expect(platform.getAppInfo()).resolves.toEqual({ version: '1.2.3' })
    await expect(platform.getLaunchUrl()).resolves.toEqual({ url: 'com.gymlab.app://pasos' })
    const handle = await platform.onAppStateChange(() => undefined)
    expect(typeof handle.remove).toBe('function')
    await expect(platform.onAppResume(() => undefined)).resolves.toBeTruthy()
    await expect(platform.onUrlOpen(() => undefined)).resolves.toBeTruthy()
    await expect(platform.onBackButton(() => undefined)).resolves.toBeTruthy()
    await expect(platform.exitApp()).resolves.toBeUndefined()
  })
})
