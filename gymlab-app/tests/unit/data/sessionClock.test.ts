// @vitest-environment jsdom
// F149.2: reloj monotónico del dispositivo. La marca vive solo en localStorage del
// dispositivo (nunca se sincroniza ni va a Dexie) y evita que atrasar la hora del
// teléfono revalide una sesión vencida.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sessionValidity } from '@/domain/sessionValidity'
import { SESSION_CLOCK_HIGHEST_KEY, observeNow } from '@/data/sessionClock'

console.log('DBG', typeof window, typeof window.localStorage, typeof window.localStorage?.clear, window.localStorage === globalThis.localStorage, Object.getOwnPropertyDescriptor(globalThis, 'localStorage'))
// En Node 25 el `localStorage` global propio tapa al de jsdom en Vitest; se usa el Storage
// real del DOM jsdom para probar el mismo contrato que el navegador.
const domWindow = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window

const at = (iso: string) => new Date(iso)

beforeEach(() => {
  vi.stubGlobal('localStorage', domWindow.localStorage)
  domWindow.localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('observeNow', () => {
  it('guarda la hora más alta como ISO en la clave del dispositivo', () => {
    const now = at('2027-01-01T10:00:00.000Z')
    expect(observeNow(now).toISOString()).toBe(now.toISOString())
    expect(localStorage.getItem('gymlab.sessionClockHighest')).toBe(now.toISOString())
  })

  it('con el reloj atrasado devuelve y conserva la hora más alta vista', () => {
    const high = at('2027-01-31T10:00:00.000Z')
    observeNow(high)
    const back = at('2027-01-01T10:00:00.000Z')
    expect(observeNow(back).toISOString()).toBe(high.toISOString())
    expect(localStorage.getItem(SESSION_CLOCK_HIGHEST_KEY)).toBe(high.toISOString())
  })

  it('un reloj que avanza actualiza la hora más alta', () => {
    observeNow(at('2027-01-01T10:00:00.000Z'))
    const later = at('2027-01-02T10:00:00.000Z')
    expect(observeNow(later).toISOString()).toBe(later.toISOString())
    expect(localStorage.getItem(SESSION_CLOCK_HIGHEST_KEY)).toBe(later.toISOString())
  })

  it('una sesión vencida sigue vencida aunque el teléfono atrase la hora', () => {
    const lastValidatedAt = '2027-01-01T10:00:00.000Z'
    const expiredNow = observeNow(at('2027-01-31T10:00:00.000Z'))
    expect(sessionValidity({ lastValidatedAt, now: expiredNow })).toMatchObject({
      state: 'expired',
      daysLeft: 0,
    })

    const clockBack = at('2027-01-10T10:00:00.000Z')
    // Sin la hora más alta, esta fecha aún tendría 21 días de vigencia.
    expect(sessionValidity({ lastValidatedAt, now: clockBack })).toMatchObject({ state: 'valid' })
    expect(sessionValidity({ lastValidatedAt, now: observeNow(clockBack) })).toMatchObject({
      state: 'expired',
      daysLeft: 0,
    })
  })

  it('un valor corrupto se trata como ausente y se reemplaza por la hora observada', () => {
    localStorage.setItem(SESSION_CLOCK_HIGHEST_KEY, 'no-es-fecha')
    const now = at('2027-01-01T10:00:00.000Z')
    expect(observeNow(now).toISOString()).toBe(now.toISOString())
    expect(localStorage.getItem(SESSION_CLOCK_HIGHEST_KEY)).toBe(now.toISOString())
  })

  it('con el storage bloqueado no lanza y usa la hora actual', () => {
    const now = at('2027-01-01T10:00:00.000Z')
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(observeNow(now).toISOString()).toBe(now.toISOString())
  })

  it('si solo falla la escritura igual devuelve la hora más alta', () => {
    const high = at('2027-01-31T10:00:00.000Z')
    localStorage.setItem(SESSION_CLOCK_HIGHEST_KEY, high.toISOString())
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => domWindow.localStorage.getItem(key),
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(observeNow(at('2027-01-01T10:00:00.000Z')).toISOString()).toBe(high.toISOString())
  })
})
