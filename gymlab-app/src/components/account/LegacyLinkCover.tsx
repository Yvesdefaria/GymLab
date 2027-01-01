// F150 U7 (S1, S6, L6): pantalla neutra delante de la app mientras el vínculo está
// entre la decisión y `linked`; la hoja va encima y no se monta nada de la app
// (onboarding, tour, logros, listas vacías ni hosts de fondo).
import { LegacyLinkSheet } from './LegacyLinkSheet'

export const LegacyLinkCover = () => (
  <>
    <div data-testid="legacy-link-cover" aria-hidden="true" className="min-h-dvh flex-1 bg-bg" />
    <LegacyLinkSheet />
  </>
)
