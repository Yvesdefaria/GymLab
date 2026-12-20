// Propósito: lib/telemetry no importa data; el consentimiento nativo se inyecta por un puerto que registra app/telemetryPort.
// Cubre: Fase 160 T8 (S6, 07c §7)
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.doUnmock('@/lib/telemetry')
  vi.doUnmock('@/data/appSettings')
  vi.resetModules()
  vi.unstubAllEnvs()
})

describe('puerto de consentimiento de telemetría', () => {
  it('sin puerto registrado es no-op (no rompe ni importa data)', async () => {
    vi.resetModules()
    const { applyTelemetryConsent } = await import('@/lib/telemetry')
    await expect(applyTelemetryConsent(false)).resolves.toBeUndefined()
  })

  it('applyTelemetryConsent pasa el resultado del gate al puerto y lo espera', async () => {
    vi.resetModules()
    let settled = false
    const port = vi.fn(async () => {
      await Promise.resolve()
      settled = true
    })
    const { applyTelemetryConsent, setTelemetryConsentPort } = await import('@/lib/telemetry')
    setTelemetryConsentPort(port)

    // En test (sin PROD) el gate apaga incluso con consentimiento true.
    const pending = applyTelemetryConsent(true)
    expect(port).toHaveBeenCalledWith(false)
    expect(settled).toBe(false)
    await pending
    expect(settled).toBe(true)
  })

  it('app/telemetryPort registra syncNativeTelemetryConsent como puerto', async () => {
    vi.resetModules()
    const setTelemetryConsentPort = vi.fn()
    const syncNativeTelemetryConsent = vi.fn()
    vi.doMock('@/lib/telemetry', () => ({ setTelemetryConsentPort }))
    vi.doMock('@/data/appSettings', () => ({ syncNativeTelemetryConsent }))

    const { registerTelemetryConsentPort } = await import('@/app/telemetryPort')
    registerTelemetryConsentPort()

    expect(setTelemetryConsentPort).toHaveBeenCalledTimes(1)
    expect(setTelemetryConsentPort).toHaveBeenCalledWith(syncNativeTelemetryConsent)
  })
})
