// Gate liviano del onboarding (F120/ONB-1): decide si el wizard debe mostrarse.
// Antes el cuerpo completo quedaba montado siempre y sus hooks (rutinas, catálogo,
// ajustes) seguían suscritos a Dexie toda la sesión aunque el onboarding ya estuviera
// hecho y el componente no renderizara nada. Acá solo corren las lecturas baratas del
// status (meta + count); el wizard se monta únicamente si de verdad va a mostrarse.
import { useOnboardingStatus } from '@/hooks/useOnboardingStatus'
import { useInitialPullHoldActive } from '@/hooks/useInitialPullHoldActive'
import { shouldShowOnboarding } from '@/domain/onboarding'
import { OnboardingWizard } from './OnboardingWizard'

export const Onboarding = () => {
  const { done, workoutCount } = useOnboardingStatus()
  const initialPullHeld = useInitialPullHoldActive()
  // `done === undefined` o la espera S11 cargando: esperar para no decidir con datos parciales.
  if (!shouldShowOnboarding({ done, workoutCount, initialPullHeld })) return null
  return <OnboardingWizard />
}
