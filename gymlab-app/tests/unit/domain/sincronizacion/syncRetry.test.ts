// Propósito: El reintento de la outbox tiene backoff acotado (30 s · 2^(n-1), tope 15 min), suma jitter sin pasar el tope y a los 8 intentos pasa a failed sin descartar la entrada.
// Cubre: F150 U3 (PLAN 149.4, diseño §4.3) · Ejecutar: npx vitest run tests/unit/domain/sincronizacion/syncRetry.test.ts
import { describe, expect, it } from 'vitest'
import {
  SYNC_MAX_ATTEMPTS,
  SYNC_RETRY_BASE_MS,
  SYNC_RETRY_MAX_MS,
  syncRetryDelayMs,
  syncRetryFailure,
} from '@/domain/sync'

const NOW = '2026-12-22T10:00:00.000Z'

describe('syncRetryDelayMs', () => {
  it('crece exponencialmente desde 30 s y se corta en 15 min', () => {
    expect(syncRetryDelayMs(1)).toBe(30_000)
    expect(syncRetryDelayMs(2)).toBe(60_000)
    expect(syncRetryDelayMs(3)).toBe(120_000)
    expect(syncRetryDelayMs(4)).toBe(240_000)
    expect(syncRetryDelayMs(5)).toBe(480_000)
    expect(syncRetryDelayMs(6)).toBe(SYNC_RETRY_MAX_MS)
    expect(syncRetryDelayMs(20)).toBe(SYNC_RETRY_MAX_MS)
    expect(SYNC_RETRY_BASE_MS).toBe(30_000)
  })

  it('suma jitter pero nunca supera el tope de 15 min', () => {
    expect(syncRetryDelayMs(1, 5_000)).toBe(35_000)
    expect(syncRetryDelayMs(10, 5_000)).toBe(SYNC_RETRY_MAX_MS)
    expect(syncRetryDelayMs(1, -100)).toBe(30_000)
  })
})

describe('syncRetryFailure', () => {
  it('incrementa intentos, queda pending con nextAttemptAt y guarda el código de error', () => {
    const result = syncRetryFailure({ attempts: 0 }, 'network', NOW, 5_000)
    expect(result).toEqual({
      status: 'pending',
      attempts: 1,
      nextAttemptAt: '2026-12-22T10:00:35.000Z',
      lastError: 'network',
    })
  })

  it('acepta Date como ahora y usa el backoff del intento nuevo', () => {
    const result = syncRetryFailure({ attempts: 2 }, 'http_503', new Date(NOW))
    expect(result).toEqual({
      status: 'pending',
      attempts: 3,
      nextAttemptAt: '2026-12-22T10:02:00.000Z',
      lastError: 'http_503',
    })
  })

  it('a los 8 intentos pasa a failed, conserva el error y no programa reintento', () => {
    expect(SYNC_MAX_ATTEMPTS).toBe(8)
    const result = syncRetryFailure({ attempts: 7 }, 'timeout', NOW)
    expect(result).toEqual({
      status: 'failed',
      attempts: 8,
      lastError: 'timeout',
    })
  })
})
