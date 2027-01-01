// F101: host del tour — dispara el arranque automático (una vez, tras el setup) y monta el overlay.
import { useEffect } from 'react'
import { useTourMeta } from '@/hooks/useTourMeta'
import { useInitialPullHoldActive } from '@/hooks/useInitialPullHoldActive'
import { shouldAutoStartTourAfterFirstPull } from '@/domain/tour'
import { useTourStore } from '@/store/tourStore'
import { TourOverlay } from './TourOverlay'

export const TourHost = () => {
  // Meta del tour en una sola suscripción (F120/T2), compartida con SectionTipHost.
  const { onboardingDone, tourPending, tourDone } = useTourMeta()
  const initialPullHeld = useInitialPullHoldActive()
  const start = useTourStore((s) => s.start)

  useEffect(() => {
    if (shouldAutoStartTourAfterFirstPull({ onboardingDone, tourPending, tourDone, initialPullHeld })) {
      start('auto')
    }
  }, [onboardingDone, tourPending, tourDone, initialPullHeld, start])

  return <TourOverlay />
}
