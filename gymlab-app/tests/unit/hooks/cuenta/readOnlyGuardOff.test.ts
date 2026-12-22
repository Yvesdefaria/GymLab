// @vitest-environment jsdom
// Propósito: Con el interruptor apagado la guardia de solo lectura es transparente: el valor/promesa/rechazo y la ejecución síncrona son los de siempre y no emite el aviso de bloqueo.
// Cubre: F148.7 S1–S3 (Q2/Q7) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/readOnlyGuardOff.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { runUserDataWrite, setUserDataReadOnly } from '@/data/readOnlyGuard'

const domWindow = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window

beforeEach(() => {
  setUserDataReadOnly(false)
  vi.stubGlobal('localStorage', domWindow.localStorage)
})

afterEach(() => {
  setUserDataReadOnly(false)
  vi.unstubAllGlobals()
})

describe('guardia de solo lectura apagada', () => {
  it('es transparente: llama a la escritura una vez, de forma síncrona, devuelve el mismo valor y no emite evento', async () => {
    expect(accountsUiEnabled()).toBe(false)
    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      const value = { saved: true }
      const write = vi.fn(() => Promise.resolve(value))
      const result = runUserDataWrite({ saved: false }, write)
      expect(write).toHaveBeenCalledTimes(1)
      expect(result).toBeInstanceOf(Promise)
      await expect(result).resolves.toBe(value)
      expect(blocked).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })

  it('conserva la misma promesa y el mismo objeto de rechazo; un throw síncrono sigue siendo síncrono', async () => {
    const pending = Promise.resolve('ok')
    const write = vi.fn(() => pending)
    expect(runUserDataWrite('fallback', write)).toBe(pending)
    expect(write).toHaveBeenCalledTimes(1)

    const rejection = new Error('falla de escritura')
    const rejected = Promise.reject(rejection)
    const got = runUserDataWrite('fallback', () => rejected)
    expect(got).toBe(rejected)
    await expect(got).rejects.toBe(rejection)

    const boom = new Error('throw síncrono')
    const throwing = vi.fn((): Promise<string> => {
      throw boom
    })
    expect(() => runUserDataWrite('fallback', throwing)).toThrow(boom)
    expect(throwing).toHaveBeenCalledTimes(1)
  })
})
