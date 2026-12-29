// Propósito: el detector distingue servidor caído, disponible y app sin configurar, y no cuelga.
// Cubre: F148.7 (Q5/Q8) · Ejecutar: npx vitest run tests/unit/data/cuenta/accountServerCheck.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkAccountServer } from '@/data/accountServerCheck'

const config = { url: 'https://ejemplo.supabase.co', anonKey: 'publica' }
const reply = (status: number) => vi.fn(async () => new Response(null, { status }))
afterEach(() => vi.useRealTimers())

describe('checkAccountServer', () => {
  it('pregunta por la salud del servicio de cuentas con la clave pública', async () => {
    const request = reply(200)
    expect(await checkAccountServer(config, request)).toBe('reachable')
    const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://ejemplo.supabase.co/auth/v1/health')
    expect(init.headers).toEqual({ apikey: 'publica' })
  })

  it.each([401, 429])('una respuesta %i significa que responde', async (status) => {
    expect(await checkAccountServer(config, reply(status))).toBe('reachable')
  })

  it.each([500, 503, 540])('una respuesta %i significa caído', async (status) => {
    expect(await checkAccountServer(config, reply(status))).toBe('unreachable')
  })

  it('sin red es caído', async () => {
    expect(await checkAccountServer(config, async () => { throw new TypeError('Failed to fetch') })).toBe('unreachable')
  })

  it('si no contesta a tiempo es caído', async () => {
    vi.useFakeTimers()
    const result = checkAccountServer(config, () => new Promise(() => undefined))
    await vi.advanceTimersByTimeAsync(8000)
    expect(await result).toBe('unreachable')
  })

  it('sin configurar no llama a nadie ni cuenta como fallo', async () => {
    const request = reply(200)
    expect(await checkAccountServer({ url: '', anonKey: '' }, request)).toBe('unknown')
    expect(await checkAccountServer({ url: 'no es una url', anonKey: 'x' }, request)).toBe('unknown')
    expect(request).not.toHaveBeenCalled()
  })
})
