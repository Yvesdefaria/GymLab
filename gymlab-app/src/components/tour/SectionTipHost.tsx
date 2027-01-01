// F101: tips de primera vez por apartado — tarjeta breve, una vez por sección.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { useTourMeta, useTourMetaActions } from '@/hooks/useTourMeta'
import { useInitialPullHoldActive } from '@/hooks/useInitialPullHoldActive'
import { useSettings } from '@/hooks/useSettings'
import {
  sectionForPath,
  shouldAutoStartTourAfterFirstPull,
  type SectionId,
} from '@/domain/tour'
import { SECTION_TIPS } from '@/i18n/tour'
import { useTourStore } from '@/store/tourStore'

export const SectionTipHost = () => {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { settings, loaded } = useSettings()
  // Meta del tour en una sola suscripción (F120/T2), compartida con TourHost.
  const { onboardingDone, tourPending, tourDone, tipsSeen } = useTourMeta()
  const initialPullHeld = useInitialPullHoldActive()
  const { getSectionsSeen, markSections } = useTourMetaActions()
  const tourOpen = useTourStore((s) => s.source !== null)
  const [activeTip, setActiveTip] = useState<SectionId | null>(null)

  const section = sectionForPath(pathname)

  // Al cambiar de ruta se oculta el tip anterior.
  useEffect(() => {
    setActiveTip(null)
  }, [pathname])

  // Entrada a una sección: si es la primera vez, se muestra y queda marcada
  // (mostrado = visto: no reaparece si te vas sin tocar «Entendido»). Nunca con el
  // wizard abierto (onboardingDone) ni con el tour en curso.
  useEffect(() => {
    if (!loaded || !onboardingDone || initialPullHeld !== false || !settings.showSectionTips || !section) {
      setActiveTip(null)
      return
    }
    // Auto-arranque pendiente: TourHost va a abrir el tour en este ciclo, así que el tip
    // no debe mostrar ni marcar la sección (tourPending se persiste antes de onboardingDone).
    if (shouldAutoStartTourAfterFirstPull({ onboardingDone, tourPending, tourDone, initialPullHeld })) {
      setActiveTip(null)
      return
    }
    // Gate imperativo: `tourOpen` puede llegar stale en el mismo commit en que el tour
    // auto-arranca (el efecto hermano de TourHost corre antes) y mostraría el tip con el
    // overlay abierto. Se mantiene `tourOpen` en deps para reaccionar a cambios en vivo.
    if (useTourStore.getState().source !== null) {
      setActiveTip(null)
      return
    }
    // Sección ya vista (reactivo): sin roundtrip a `meta` por navegación (F120/T2).
    // Si el tip de esta sección está en pantalla, el return lo deja hasta su cierre.
    if (tipsSeen[section]) return
    let alive = true
    void (async () => {
      // Merge con lo ÚLTIMO persistido: el tour pudo marcar las secciones cubiertas en
      // este mismo ciclo y un snapshot de render las pisaría (carrera destapada por el e2e).
      const latest = await getSectionsSeen()
      if (!alive || latest[section]) return
      setActiveTip(section)
      await markSections([section])
    })()
    return () => {
      alive = false
    }
  }, [pathname, loaded, onboardingDone, initialPullHeld, settings.showSectionTips, section, tourOpen, tourPending, tourDone, tipsSeen])

  if (!activeTip) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[95] flex justify-center px-4">
      <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-border bg-bg-elevated p-4 shadow-xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">{t('tour.ui.tipLabel')}</p>
        <p className="mt-1 text-sm leading-relaxed text-fg">{t(SECTION_TIPS[activeTip].bodyKey)}</p>
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={() => setActiveTip(null)}
            className="min-h-[44px] rounded-xl px-3 text-sm font-semibold text-accent-soft"
          >
            {t('tour.ui.tipDismiss')}
          </button>
        </div>
      </div>
    </div>
  )
}
