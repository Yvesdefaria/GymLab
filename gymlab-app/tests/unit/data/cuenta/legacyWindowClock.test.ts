// @vitest-environment jsdom
// Propósito: La ventana legacy usa el reloj que no retrocede (149.2) y comparte la hora más alta vista con la sesión (decisión del usuario 2026-12-18).
// Cubre: count the legacy window on the monotonic session clock
// Cierre pre-push S6: la ventana legacy usa el reloj que no retrocede (149.2) y comparte la
// hora más alta vista con la sesión (decisión del usuario 2026-12-18).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { legacyWindowStateNow } from '@/data/legacyWindowClock'
import { SESSION_CLOCK_HIGHEST_KEY, observeNow } from '@/data/sessionClock'

const CUTOVER = '2026-01-01'
const at = (iso: string) => new Date(`${iso}T12:00:00`)

// En Node 25 el `localStorage` global propio tapa al de jsdom: se usa el del DOM (como sessionClock.test).
const domWindow = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window
beforeEach(() => {
  vi.stubGlobal('localStorage', domWindow.localStorage)
  domWindow.localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

describe('legacyWindowStateNow', () => {
  it('primer uso sin hora guardada: usa la hora actual', () => {
    expect(legacyWindowStateNow({ cohort: 'legacy', cutoverLocalDate: CUTOVER, now: at('2026-01-10') })).toEqual({
      phase: 'open', day: 10, daysLeft: 81, readOnlyFrom: '2026-04-01',
    })
  })

  it('avanza con el tiempo normal', () => {
    legacyWindowStateNow({ cohort: 'legacy', cutoverLocalDate: CUTOVER, now: at('2026-01-10') })
    expect(legacyWindowStateNow({ cohort: 'legacy', cutoverLocalDate: CUTOVER, now: at('2026-04-01') })).toEqual({
      phase: 'readOnly', day: 91, daysLeft: 0, readOnlyFrom: '2026-04-01',
    })
  })

  it('atrasar el reloj dentro de la ventana no da días de más', () => {
    legacyWindowStateNow({ cohort: 'legacy', cutoverLocalDate: CUTOVER, now: at('2026-03-01') })
    const state = legacyWindowStateNow({ cohort: 'legacy', cutoverLocalDate: CUTOVER, now: at('2026-01-05') })
    expect(state).toMatchObject({ phase: 'open', day: 60, daysLeft: 31 })
  })

  it('comparte la hora más alta con el reloj de sesión', () => {
    observeNow(at('2026-02-01'))
    const state = legacyWindowStateNow({ cohort: 'legacy', cutoverLocalDate: CUTOVER, now: at('2026-01-02') })
    expect(state.day).toBe(32)
    legacyWindowStateNow({ cohort: 'legacy', cutoverLocalDate: CUTOVER, now: at('2026-02-20') })
    expect(localStorage.getItem(SESSION_CLOCK_HIGHEST_KEY)).toBe(at('2026-02-20').toISOString())
  })

  it('la cohorte nueva nunca ve la ventana', () => {
    expect(legacyWindowStateNow({ cohort: 'new', cutoverLocalDate: CUTOVER, now: at('2026-01-10') }).phase).toBe('none')
  })
})
