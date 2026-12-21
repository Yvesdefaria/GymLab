// @vitest-environment jsdom
// Propósito: Los hosts del widget no escapan rechazos fire-and-forget y limpian listeners al desmontar.
// Cubre: 84d.followups (c)
// 84d.followups (c) (lote 27): los caminos fire-and-forget de los hosts del
// widget no deben escapar como unhandled rejections — fresh read del sync host y
// limpiezas de listener en ambos hosts (captura determinística, patrón lote 18).
// lote 29 (R3-1/R3-3): la lectura fresca se asertá consumida (2 llamadas) y el
// rechazo de la propia promesa de addListener queda cubierto en ambos hooks.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'

// Dexie captura `indexedDB` del global al evaluar el módulo (patrón useWorkoutNoteLoad).
vi.hoisted(() => {
  Object.defineProperty(globalThis, 'indexedDB', {
    value: {},
    configurable: true,
    writable: true,
  })
})

type ListenerHandle = { remove: () => Promise<void> }
type AddListenerImpl = (event: string, cb: unknown) => Promise<ListenerHandle>

// addListener NO va por vi.fn (lote 29 R3-3): el tracking de vitest absorbe los
// rechazos de las promesas que devuelve un spy (settledResults), así que el rechazo
// de `addListener` jamás se vería como unhandled y el caso quedaría inobservable.
// Con una función común + impl por ref, el rechazo real se emite y el test muerde.
const { getByDateSpy, getGoalSpy, getStrideSpy, getLaunchUrlSpy, getPlatformSpy, widgetUpdateSpy, addListenerCalls, addListenerImplRef } =
  vi.hoisted(() => ({
    getByDateSpy: vi.fn(async (_date: string): Promise<{ steps?: number } | undefined> => undefined),
    getGoalSpy: vi.fn(async (): Promise<number> => 10_000),
    getStrideSpy: vi.fn(async (): Promise<number> => 70),
    getLaunchUrlSpy: vi.fn(async (): Promise<{ url?: string } | undefined> => undefined),
    getPlatformSpy: vi.fn(() => 'android'),
    widgetUpdateSpy: vi.fn(async (_snapshot: unknown) => undefined),
    addListenerCalls: [] as Array<{ event: string; cb: unknown }>,
    addListenerImplRef: {
      current: (() => Promise.resolve({ remove: async () => undefined })) as AddListenerImpl,
    },
  }))

vi.mock('@/data/repositories/facades/steps', () => ({
  stepRepo: { getByDate: getByDateSpy, getGoal: getGoalSpy, getStrideLengthCm: getStrideSpy },
}))
vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({ update: widgetUpdateSpy }),
}))
vi.mock('@/platform', () => ({
  capabilities: () => {
    const android = getPlatformSpy() === 'android'
    return { widget: android, widgetDeepLink: android }
  },
  platformName: () => getPlatformSpy(),
  isNative: () => getPlatformSpy() !== 'web',
  onAppStateChange: (cb: unknown) => {
    addListenerCalls.push({ event: 'appStateChange', cb })
    return addListenerImplRef.current('appStateChange', cb)
  },
  onUrlOpen: (cb: unknown) => {
    addListenerCalls.push({ event: 'appUrlOpen', cb })
    return addListenerImplRef.current('appUrlOpen', cb)
  },
  getLaunchUrl: getLaunchUrlSpy,
}))

import { toLocalDateStr } from '@/domain/dates'
import { useWidgetSyncHost } from '@/hooks/useWidgetSyncHost'
import { useWidgetDeepLinks } from '@/hooks/useWidgetDeepLinks'

const LocationProbe = ({ onPath }: { onPath: (path: string) => void }) => {
  onPath(useLocation().pathname)
  return null
}

const routerWrapper = (onPath: (path: string) => void) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={['/']}>
        <LocationProbe onPath={onPath} />
        {children}
      </MemoryRouter>
    )
  }

// Colector determinístico de rechazos sin manejar.
const rejections: unknown[] = []
const onRejection = (reason: unknown) => {
  rejections.push(reason)
}

// Deja correr el arranque del querier de Dexie (setTimeout 0) y sus tickers.
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5))
  })
// Tick real para que Node emita `unhandledRejection` si la cadena rechazó sin catch.
const waitRejectionTick = () => new Promise((resolve) => setTimeout(resolve, 10))

beforeEach(() => {
  rejections.length = 0
  process.on('unhandledRejection', onRejection)
  getByDateSpy.mockReset()
  getByDateSpy.mockResolvedValue(undefined)
  getGoalSpy.mockReset()
  getGoalSpy.mockResolvedValue(10_000)
  getStrideSpy.mockReset()
  getStrideSpy.mockResolvedValue(70)
  widgetUpdateSpy.mockReset()
  addListenerCalls.length = 0
  addListenerImplRef.current = () => Promise.resolve({ remove: async () => undefined })
  getLaunchUrlSpy.mockReset()
  getPlatformSpy.mockReset()
  getPlatformSpy.mockReturnValue('android')
})

afterEach(() => {
  cleanup()
  process.off('unhandledRejection', onRejection)
})

describe('useWidgetSyncHost — caminos fire-and-forget (84d.followups c)', () => {
  it('un fresh read que rechaza no escapa como unhandled rejection', async () => {
    let onActive: ((state: { isActive: boolean }) => void) | undefined
    addListenerImplRef.current = (_event, cb) => {
      onActive = cb as (state: { isActive: boolean }) => void
      return Promise.resolve({ remove: async () => undefined })
    }
    getByDateSpy.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('db caída'))

    renderHook(() => useWidgetSyncHost())
    await settle()

    expect(onActive).toBeTypeOf('function')
    await act(async () => {
      onActive?.({ isActive: true })
    })
    await waitRejectionTick()

    expect(rejections).toEqual([])
    // lote 29 (R3-1): la lectura fresca ocurrió de verdad (la 2ª llamada consumió el
    // rechazo encolado); sin ella, el aserto de arriba pasaría en vacío.
    expect(getByDateSpy).toHaveBeenCalledTimes(2)
  })

  it('una limpieza de listener que rechaza no escapa como unhandled rejection', async () => {
    addListenerImplRef.current = () =>
      Promise.resolve({
        remove: async () => {
          throw new Error('remove caído')
        },
      })

    const { unmount } = renderHook(() => useWidgetSyncHost())
    await settle()
    expect(addListenerCalls).toEqual([{ event: 'appStateChange', cb: expect.any(Function) }])

    unmount()
    await waitRejectionTick()

    expect(rejections).toEqual([])
  })

  // lote 29 (R3-3): el rechazo de la propia promesa de addListener (no solo el del
  // remove posterior) tampoco debe escapar como unhandled. El turno extra antes del
  // unmount modela la ventana real (el cleanup puede llegar mucho después del rechazo).
  it('una promesa de addListener rechazando no escapa como unhandled rejection', async () => {
    addListenerImplRef.current = () => Promise.reject(new Error('addListener caído'))

    const { unmount } = renderHook(() => useWidgetSyncHost())
    await settle()
    expect(addListenerCalls).toEqual([{ event: 'appStateChange', cb: expect.any(Function) }])

    // Turno de macrotask SIN cleanup todavía: acá es donde Node emitiría el rechazo
    // huérfano (fuera de `act`, igual que en la vida real entre el arranque y el unmount).
    await waitRejectionTick()
    unmount()
    await waitRejectionTick()

    expect(rejections).toEqual([])
  })

  // F135.7 (S3): el push de la web al volver a primer plano relee los pasos frescos
  // de Dexie y los empuja con la meta, la zancada y la fecha local de hoy (el piso
  // del total en vivo del widget se aplica en el nativo). En segundo plano no toca
  // Dexie ni empuja.
  it('al volver a primer plano empuja el snapshot fresco de hoy; en segundo plano no', async () => {
    let onActive: ((state: { isActive: boolean }) => void) | undefined
    addListenerImplRef.current = (_event, cb) => {
      onActive = cb as (state: { isActive: boolean }) => void
      return Promise.resolve({ remove: async () => undefined })
    }
    const today = toLocalDateStr()
    getByDateSpy.mockImplementation(async (date: string) =>
      date === today ? { steps: 4_321 } : undefined,
    )

    renderHook(() => useWidgetSyncHost())
    await settle()
    expect(onActive).toBeTypeOf('function')
    // El montaje arma el debounce de 1 s: todavía no empujó nada.
    expect(widgetUpdateSpy).not.toHaveBeenCalled()

    await act(async () => {
      onActive?.({ isActive: false })
    })
    await settle()
    expect(widgetUpdateSpy).not.toHaveBeenCalled()
    expect(getByDateSpy).toHaveBeenCalledTimes(1)

    await act(async () => {
      onActive?.({ isActive: true })
    })
    await settle()
    expect(getByDateSpy).toHaveBeenLastCalledWith(today)
    expect(widgetUpdateSpy).toHaveBeenCalledTimes(1)
    expect(widgetUpdateSpy).toHaveBeenCalledWith({
      steps: 4_321,
      goal: 10_000,
      date: today,
      strideCm: 70,
    })
  })
})

describe('useWidgetDeepLinks — limpieza del listener (84d.followups c)', () => {
  it('una limpieza de listener que rechaza no escapa como unhandled rejection', async () => {
    addListenerImplRef.current = () =>
      Promise.resolve({
        remove: async () => {
          throw new Error('remove caído')
        },
      })

    const { unmount } = renderHook(() => useWidgetDeepLinks(), {
      wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter>,
    })
    await settle()
    expect(addListenerCalls).toEqual([{ event: 'appUrlOpen', cb: expect.any(Function) }])

    unmount()
    await waitRejectionTick()

    expect(rejections).toEqual([])
  })

  // lote 29 (R3-3): mismo caso para el host de deep links (turno extra antes del
  // unmount, igual que arriba).
  it('una promesa de addListener rechazando no escapa como unhandled rejection', async () => {
    addListenerImplRef.current = () => Promise.reject(new Error('addListener caído'))

    const { unmount } = renderHook(() => useWidgetDeepLinks(), {
      wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter>,
    })
    await settle()
    expect(addListenerCalls).toEqual([{ event: 'appUrlOpen', cb: expect.any(Function) }])

    await waitRejectionTick()
    unmount()
    await waitRejectionTick()

    expect(rejections).toEqual([])
  })
})

// F135.7 (S5): el toque en la notificación o el widget abre /pasos; el host de deep
// links navega con la URL de lanzamiento o con appUrlOpen, y no navega con URLs ajenas.
describe('useWidgetDeepLinks — navegación a /pasos (F135.7, S5)', () => {
  it('abre /pasos con la URL de lanzamiento en frío', async () => {
    getLaunchUrlSpy.mockResolvedValue({ url: 'com.gymlab.app://pasos' })
    let path = '/'

    renderHook(() => useWidgetDeepLinks(), {
      wrapper: routerWrapper((next) => {
        path = next
      }),
    })
    await settle()

    expect(path).toBe('/pasos')
  })

  it('navega a /pasos al recibir appUrlOpen del widget', async () => {
    let onUrl: ((event: { url: string }) => void) | undefined
    addListenerImplRef.current = (_event, cb) => {
      onUrl = cb as (event: { url: string }) => void
      return Promise.resolve({ remove: async () => undefined })
    }
    let path = '/'

    renderHook(() => useWidgetDeepLinks(), {
      wrapper: routerWrapper((next) => {
        path = next
      }),
    })
    await settle()
    expect(onUrl).toBeTypeOf('function')

    await act(async () => {
      onUrl?.({ url: 'com.gymlab.app://pasos' })
    })

    expect(path).toBe('/pasos')
  })

  it('no navega con URLs de otro scheme u otro host', async () => {
    getLaunchUrlSpy.mockResolvedValue({ url: 'https://ejemplo.test/pasos' })
    let onUrl: ((event: { url: string }) => void) | undefined
    addListenerImplRef.current = (_event, cb) => {
      onUrl = cb as (event: { url: string }) => void
      return Promise.resolve({ remove: async () => undefined })
    }
    let path = '/'

    renderHook(() => useWidgetDeepLinks(), {
      wrapper: routerWrapper((next) => {
        path = next
      }),
    })
    await settle()

    await act(async () => {
      onUrl?.({ url: 'com.gymlab.app://otro' })
    })

    expect(path).toBe('/')
  })
})
