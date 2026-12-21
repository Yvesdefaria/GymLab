// Providers de la app: arranque no bloqueante (F103/T3). La shell se pinta
// apenas se aplica el idioma guardado y el seed sigue en segundo plano; el
// estado compartido vive en `app/seeding.tsx` (`useSeedingStatus`).
import type { ReactNode } from 'react'
import { SettingsProvider } from '@/hooks/SettingsProvider'
import { ExerciseCatalogProvider } from '@/hooks/ExerciseCatalogProvider'
import { SeedingProvider } from './seeding'
import { registerTelemetryConsentPort } from './telemetryPort'

// Composition root: registra el puente nativo de consentimiento antes de montar
// la shell; lib/telemetry no importa data (Fase 160 T8, 07c §7).
registerTelemetryConsentPort()

type ProvidersProps = {
  children: ReactNode
}

export const Providers = ({ children }: ProvidersProps) => (
  <SeedingProvider>
    <SettingsProvider>
      <ExerciseCatalogProvider>{children}</ExerciseCatalogProvider>
    </SettingsProvider>
  </SeedingProvider>
)
