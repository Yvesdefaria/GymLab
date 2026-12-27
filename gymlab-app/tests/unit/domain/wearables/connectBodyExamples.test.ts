// Propósito: la pantalla Reloj no nombra como compatible una app que no escribe en Health Connect con Android 14+.
// Cubre: Fase 161 T9 (S9, L18) · Ejecutar: npx vitest run tests/unit/domain/wearables/connectBodyExamples.test.ts
import { describe, expect, it } from 'vitest'
import { en } from '@/i18n/locales/en'
import { es } from '@/i18n/locales/es'

describe('ejemplos de apps compatibles', () => {
  it('no incluye FitCloudPro y conserva los ejemplos comprobados', () => {
    for (const texto of [es.wearables.connectBody, en.wearables.connectBody]) {
      expect(texto).not.toContain('FitCloudPro')
      expect(texto).toContain('Samsung Health, Garmin Connect')
      expect(texto).toContain('Fitbit')
    }
  })
})
