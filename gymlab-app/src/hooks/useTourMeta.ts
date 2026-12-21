// F120/W2 (T2): estado de meta del tour en UNA sola suscripción compartida por
// TourHost y SectionTipHost (antes cada host abría 3-4 liveQueries por clave).
import { useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { metaRepo } from '@/data/repositories/facades/meta'
import { ONBOARDING_DONE_META_KEY } from '@/domain/onboarding'
import {
  SECTION_TIPS_SEEN_META_KEY,
  TOUR_DONE_META_KEY,
  TOUR_PENDING_META_KEY,
  markSectionsSeen,
  type SectionId,
  type SectionTipsSeen,
} from '@/domain/tour'

export interface TourMeta {
  onboardingDone: boolean
  tourPending: boolean
  tourDone: boolean
  tipsSeen: SectionTipsSeen
}

// Referencia estable para el estado de carga: consumirla no re-dispara efectos.
const EMPTY_TOUR_META: TourMeta = {
  onboardingDone: false,
  tourPending: false,
  tourDone: false,
  tipsSeen: {},
}

// Lee las claves del tour en una transacción de lectura y las mantiene reactivas.
export const useTourMeta = (): TourMeta =>
  useLiveQuery(
    async () => {
      const [onboardingDone, tourPending, tourDone, tipsSeen] = await Promise.all([
        metaRepo.getJson<boolean>(ONBOARDING_DONE_META_KEY, false),
        metaRepo.getJson<boolean>(TOUR_PENDING_META_KEY, false),
        metaRepo.getJson<boolean>(TOUR_DONE_META_KEY, false),
        metaRepo.getJson<SectionTipsSeen>(SECTION_TIPS_SEEN_META_KEY, {}),
      ])
      return { onboardingDone, tourPending, tourDone, tipsSeen }
    },
    []
  ) ?? EMPTY_TOUR_META

// Acciones del tour (F144.6): TourOverlay y SectionTipHost no importan metaRepo.
export const useTourMetaActions = () => {
  const setTourPending = useCallback(
    (value: boolean) => metaRepo.setJson(TOUR_PENDING_META_KEY, value),
    [],
  )
  const markTourDone = useCallback(async () => {
    await metaRepo.setJson(TOUR_DONE_META_KEY, true)
    await metaRepo.setJson(TOUR_PENDING_META_KEY, false)
  }, [])
  const getSectionsSeen = useCallback(
    () => metaRepo.getJson<SectionTipsSeen>(SECTION_TIPS_SEEN_META_KEY, {}),
    [],
  )
  const markSections = useCallback(async (ids: SectionId[]) => {
    const current = await getSectionsSeen()
    await metaRepo.setJson(SECTION_TIPS_SEEN_META_KEY, markSectionsSeen(current, ids))
  }, [getSectionsSeen])
  return { setTourPending, markTourDone, getSectionsSeen, markSections }
}
