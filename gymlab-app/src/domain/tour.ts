// F101: tour guiado y tips de primera vez — claves de meta y helpers puros.
import { META_KEYS } from './metaKeys'

export const TOUR_DONE_META_KEY = META_KEYS.tourDone
export const TOUR_PENDING_META_KEY = META_KEYS.tourPending
export const SECTION_TIPS_SEEN_META_KEY = META_KEYS.sectionTipsSeen

export const SECTION_IDS = ['inicio', 'rutinas', 'estadisticas', 'logros', 'mas', 'perfil'] as const
export type SectionId = (typeof SECTION_IDS)[number]

export type SectionTipsSeen = Partial<Record<SectionId, true>>

// Secciones que el tour ya explica: al completarlo no repetimos sus tips.
export const TOUR_COVERED_SECTIONS: SectionId[] = ['inicio', 'rutinas', 'estadisticas', 'logros', 'mas']

// El tour automático corre una sola vez, después del setup (las tres condiciones juntas).
export const shouldAutoStartTour = ({
  onboardingDone,
  tourPending,
  tourDone,
}: {
  onboardingDone: boolean
  tourPending: boolean
  tourDone: boolean
}): boolean => onboardingDone && tourPending && !tourDone

// F150 U7 (S11, L6): el tour también espera a que termine la primera descarga de
// una cuenta nueva en este teléfono; con la espera aún cargando (`undefined`) no arranca.
export const shouldAutoStartTourAfterFirstPull = ({
  onboardingDone,
  tourPending,
  tourDone,
  initialPullHeld,
}: {
  onboardingDone: boolean
  tourPending: boolean
  tourDone: boolean
  initialPullHeld: boolean | undefined
}): boolean =>
  initialPullHeld === false && shouldAutoStartTour({ onboardingDone, tourPending, tourDone })

// Ruta → sección de tips (por prefijo; `/` exacto es Inicio).
export const sectionForPath = (pathname: string): SectionId | null => {
  if (pathname === '/') return 'inicio'
  if (pathname.startsWith('/rutinas')) return 'rutinas'
  if (pathname.startsWith('/estadisticas')) return 'estadisticas'
  if (pathname.startsWith('/logros')) return 'logros'
  if (pathname.startsWith('/mas')) return 'mas'
  if (pathname.startsWith('/perfil')) return 'perfil'
  return null
}

export const markSectionsSeen = (seen: SectionTipsSeen, ids: SectionId[]): SectionTipsSeen => {
  const next: SectionTipsSeen = { ...seen }
  for (const id of ids) next[id] = true
  return next
}
