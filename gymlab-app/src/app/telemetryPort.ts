// Composition root de telemetría (Fase 160 T8, 07c §7): registra el puente
// nativo de consentimiento en el puerto de lib/telemetry para que lib no importe
// data/appSettings.
import { syncNativeTelemetryConsent } from '@/data/appSettings'
import { setTelemetryConsentPort } from '@/lib/telemetry'

export const registerTelemetryConsentPort = (): void => {
  setTelemetryConsentPort(syncNativeTelemetryConsent)
}
