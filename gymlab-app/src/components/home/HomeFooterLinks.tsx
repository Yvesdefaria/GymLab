// Pie del home: plantillas rápidas y atajos de navegación (Fase 160 T3, 07c H8).
import { QuickTemplates } from "@/components/quick/QuickTemplates"
import { HomeMiscLinks } from "@/components/home/HomeMiscLinks"
import type { Exercise } from "@/domain/types"

interface HomeFooterLinksProps {
  localizedCatalogExercises: Exercise[]
  calendarAnchor: boolean
}

export const HomeFooterLinks = ({
  localizedCatalogExercises,
  calendarAnchor,
}: HomeFooterLinksProps) => (
  <>
    <QuickTemplates exercises={localizedCatalogExercises} />
    <HomeMiscLinks calendarAnchor={calendarAnchor} />
  </>
)
