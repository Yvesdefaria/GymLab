// Propósito: Aplicar la sesión de autenticación a la base activa (C1).
// Cubre: F148.4
// F148.4: aplicar la sesión de autenticación a la base activa (C1). Cambiar de cuenta o
// cerrar sesión escribe el id y recarga; la misma cuenta (p. ej. renovación del token)
// nunca recarga, para no entrar en un bucle.
import { describe, expect, it, vi } from 'vitest'
import { applySession } from '@/data/accountSession'
import type { AuthSession } from '@/domain/auth'

const A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const B = '11111111-2222-4333-8444-555555555555'
const session = (userId: string): AuthSession => ({
  userId,
  email: 'yo@ejemplo.com',
  expiresAt: '2027-01-01T00:00:00.000Z',
  method: 'email',
})

const deps = (current: string | null) => {
  const written: (string | null)[] = []
  const reload = vi.fn()
  return {
    written,
    reload,
    d: {
      currentAccountId: () => current,
      writeActiveAccountId: (id: string | null) => {
        if (id !== null && !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Id de cuenta inválido')
        written.push(id)
      },
      reload,
    },
  }
}

describe('applySession', () => {
  it('iniciar sesión sin cuenta activa guarda el id y recarga', () => {
    const h = deps(null)
    expect(applySession(session(A), h.d)).toBe('switched')
    expect(h.written).toEqual([A])
    expect(h.reload).toHaveBeenCalledTimes(1)
  })

  it('la misma cuenta (renovación del token) no recarga', () => {
    const h = deps(A)
    expect(applySession(session(A), h.d)).toBe('unchanged')
    expect(h.written).toEqual([])
    expect(h.reload).not.toHaveBeenCalled()
  })

  it('otra cuenta cambia la base y recarga', () => {
    const h = deps(A)
    expect(applySession(session(B), h.d)).toBe('switched')
    expect(h.written).toEqual([B])
    expect(h.reload).toHaveBeenCalledTimes(1)
  })

  it('cerrar sesión vuelve a la base sin cuenta y recarga', () => {
    const h = deps(A)
    expect(applySession(null, h.d)).toBe('switched')
    expect(h.written).toEqual([null])
    expect(h.reload).toHaveBeenCalledTimes(1)
  })

  it('sin sesión y sin cuenta activa no hace nada', () => {
    const h = deps(null)
    expect(applySession(null, h.d)).toBe('unchanged')
    expect(h.reload).not.toHaveBeenCalled()
  })

  it('un id inválido no recarga ni cambia nada', () => {
    const h = deps(null)
    expect(() => applySession(session('../otra'), h.d)).toThrow()
    expect(h.written).toEqual([])
    expect(h.reload).not.toHaveBeenCalled()
  })
})
