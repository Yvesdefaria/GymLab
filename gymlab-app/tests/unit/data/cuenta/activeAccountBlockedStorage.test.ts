// Propósito: Con localStorage bloqueado, la app arranca con la base anónima en vez de fallar.
// Cubre: boot with the anonymous database when localStorage is blocked
// Review nativo review-4ffe0304ac3581a0 (R3-001): con el acceso a `localStorage`
// bloqueado (WebView u origen con almacenamiento deshabilitado), leer la propiedad global
// lanza SecurityError. La app debe arrancar con la base anónima, no fallar.
import { afterEach, describe, expect, it } from 'vitest'
import { readActiveAccountId, writeActiveAccountId } from '@/data/activeAccount'
import { observeNow } from '@/data/sessionClock'

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
  else delete (globalThis as { localStorage?: unknown }).localStorage
})

const blockStorage = () =>
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('blocked', 'SecurityError')
    },
  })

describe('cuenta activa con localStorage bloqueado', () => {
  it('leer sin storage explícito cuenta como «sin cuenta» en vez de lanzar', () => {
    blockStorage()
    expect(readActiveAccountId()).toBeNull()
  })

  it('escribir sin storage explícito no lanza (no hay dónde guardar)', () => {
    blockStorage()
    expect(() => writeActiveAccountId(null)).not.toThrow()
  })

  it('el reloj de sesión sigue funcionando sin storage', () => {
    blockStorage()
    const now = new Date('2026-12-15T10:00:00Z')
    expect(observeNow(now).toISOString()).toBe(now.toISOString())
  })
})
