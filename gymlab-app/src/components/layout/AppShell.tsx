// Marco general de la app: shell siempre visible; el contenido y los hosts que
// dependen de datos esperan a que el seed termine (F103/T3).
import { Suspense, lazy, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { i18n } from '@/i18n'
import { useLocation, Outlet } from 'react-router-dom'
import { useSeedingStatus } from '@/app/seeding'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { useSettings } from '@/hooks/useSettings'
import { useLinkCover } from '@/hooks/linkCoverContext'
import { useNotificationScheduling } from '@/hooks/useNotifications'
import { useHealthSyncHost } from '@/hooks/useHealthSyncHost'
import { useWidgetSyncHost } from '@/hooks/useWidgetSyncHost'
import { useLiveStepsLanguage } from '@/hooks/useLiveStepsLanguage'
import { useWidgetDeepLinks } from '@/hooks/useWidgetDeepLinks'
import { useHardwareBack } from '@/hooks/useHardwareBack'
import { AchievementsDataProvider } from '@/hooks/useAchievementsData'
import { applyTelemetryConsent, track } from '@/lib/telemetry'
import { TabBar } from './TabBar'
import { SHELL_MAX_W } from './shellWidth'
import { Loader } from '@/components/ui/Loader'
import { SeedingGate } from './SeedingGate'
import { DeferredMount } from './DeferredMount'
import { TourHost } from '@/components/tour/TourHost'
import { SectionTipHost } from '@/components/tour/SectionTipHost'

// F148.7: el host de la ventana legacy (popups + aviso bloqueado) vive en un chunk
// diferido y solo se monta con el interruptor encendido.
const LegacyWindowHost = lazy(() =>
  import('@/components/legacy/LegacyWindowHost').then((m) => ({ default: m.LegacyWindowHost })),
)

// F150 U7: puerta que lleva a «Más» con la hoja del vínculo tras iniciar sesión.
// Diferida: con el interruptor apagado no se descarga nada de cuentas.
const LegacyLinkGate = lazy(() =>
  import('@/components/account/LegacyLinkGate').then((m) => ({ default: m.LegacyLinkGate })),
)

// F150 U7 L6: pantalla neutra sobre la base de la cuenta antes de `linked`.
// El copy EN del vínculo se carga con el chunk, antes del primer paint de la hoja.
const LegacyLinkCover = lazy(async () => {
  const [m, copy] = await Promise.all([
    import('@/components/account/LegacyLinkCover'),
    import('@/i18n/linkCopy'),
  ])
  if (i18n.language === 'en') await copy.ensureEnLinkCopy()
  return { default: m.LegacyLinkCover }
})

const Onboarding = lazy(() =>
  import('@/components/onboarding/Onboarding').then((m) => ({ default: m.Onboarding }))
)

// Host de logros lazy: solo difiere el chunk del modal. Las liveQueries de
// Dexie viven en AchievementsDataProvider (eager, capa única compartida con
// /logros); al ser reactivas, cualquier desbloqueo posterior sigue capturándose.
const AchievementsHost = lazy(() =>
  import('@/components/achievements/AchievementsHost').then((m) => ({ default: m.AchievementsHost }))
)

// Hosts que tocan datos sembrables (recordatorios y salud): no deben montarse
// durante el reseed, cuando los catálogos se vacían y reconstruyen.
const DataHosts = () => {
  useNotificationScheduling()
  useHealthSyncHost()
  useWidgetSyncHost()
  // F135.4 (S5): el idioma de la app viaja a la notificación del widget en vivo.
  useLiveStepsLanguage()
  return null
}

// Monta el layout mobile-first, las rutas con lazy loading y el onboarding si procede.
export const AppShell = () => {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { settings, loaded } = useSettings()
  const linkCover = useLinkCover()
  const coveringLink = linkCover.coversApp
  // Deep link del widget: vive en el shell (no en DataHosts) porque solo necesita el router.
  useWidgetDeepLinks()
  // Único listener del back físico de Android: los overlays se registran en la pila (F134/T1).
  useHardwareBack()
  const { status, error, retry } = useSeedingStatus()
  const ready = status === 'ready'
  const telemetryBooted = useRef(false)

  // Inicia la telemetría solo al conocer el consentimiento persistido, respetando el toggle de Ajustes.
  useEffect(() => {
    if (!loaded || telemetryBooted.current) return
    telemetryBooted.current = true
    void applyTelemetryConsent(settings.telemetry)
  }, [loaded, settings.telemetry])

  // Registra cada pantalla visitada (solo la ruta) de forma pseudónima: la query
  // puede llevar texto libre del buscador y no debe salir del dispositivo.
  useEffect(() => {
    track('screen_view', { path: pathname })
    const calc = pathname.match(/^\/calculadoras\/([a-z0-9-]+)\/?$/)
    if (calc) track('calculator_opened', { slug: calc[1] })
  }, [pathname])

  if (coveringLink) {
    return (
      <div className={`relative mx-auto flex min-h-dvh w-full ${SHELL_MAX_W} flex-col bg-bg overflow-x-clip app-shell-frame`}>
        <div className="app-grain" aria-hidden="true" />
        <Suspense
          fallback={<div data-testid="legacy-link-cover" aria-hidden="true" className="min-h-dvh flex-1 bg-bg" />}
        >
          <LegacyLinkCover />
        </Suspense>
      </div>
    )
  }

  return (
    <div className={`relative mx-auto flex min-h-dvh w-full ${SHELL_MAX_W} flex-col bg-bg overflow-x-clip app-shell-frame`}>
      <div className="app-grain" aria-hidden="true" />
      {/* Enlace de accesibilidad para saltar directamente al contenido principal. */}
      <a
        href="#contenido"
        className="sr-only z-[100] rounded-lg bg-cta px-4 py-2 text-sm font-semibold text-on-gold focus:not-sr-only focus:absolute focus:left-3 focus:top-3"
      >
        {t('layout.shell.skipToContent')}
      </a>
      <main
        id="contenido"
        className="flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))]"
      >
        {ready ? (
          // Capa única de datos de logros para toda la app: el host global y
          // /logros (y perfil/pasos) comparten el mismo fan-out de Dexie.
          <AchievementsDataProvider>
            <Suspense fallback={<Loader />}>
              <Outlet />
            </Suspense>
            {/* El modal de logros no compite con el primer paint (F103/T7). */}
            <DeferredMount>
              <Suspense fallback={null}>
                <AchievementsHost />
              </Suspense>
            </DeferredMount>
            {/* Notificaciones y salud van DENTRO del proveedor (F120/N1): consumen sus
                workouts/racha en vez de declarar una segunda lectura app-wide. Siguen
                montándose tras el primer idle (F103/T7) y no renderizan layout. */}
            <DeferredMount>
              <DataHosts />
            </DeferredMount>
          </AchievementsDataProvider>
        ) : (
          <SeedingGate status={status} error={error} onRetry={retry} />
        )}
      </main>
      <TabBar />
      {ready && (
        <>
          <Suspense fallback={null}>
            <Onboarding />
          </Suspense>
          <TourHost />
          <SectionTipHost />
          {accountsUiEnabled() && (
            <>
              <Suspense fallback={null}>
                <LegacyWindowHost />
              </Suspense>
              <Suspense fallback={null}>
                <LegacyLinkGate />
              </Suspense>
            </>
          )}
        </>
      )}
    </div>
  )
}
