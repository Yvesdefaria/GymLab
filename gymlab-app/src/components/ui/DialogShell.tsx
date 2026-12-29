// Envoltorio común de los diálogos `panel-floating` (F160.F): fondo que cierra al tocar,
// panel que no propaga el toque, semántica de diálogo y cierre con Escape o back físico.
// El contenido y su botón de cerrar los pone cada diálogo. Las hojas con otro diseño
// (BottomSheet, StepSheet, celebraciones, pantallas completas) no lo usan a propósito.
import type { ReactNode } from 'react'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'

type DialogName =
  | { 'aria-label': string; 'aria-labelledby'?: undefined }
  | { 'aria-labelledby': string; 'aria-label'?: undefined }

type Props = DialogName & {
  role?: 'dialog' | 'alertdialog'
  // Por encima de otro diálogo abierto (p. ej. elegir foto desde el selector de avatar).
  elevated?: boolean
  panelClassName: string
  onDismiss: () => void
  children: ReactNode
}

export const DialogShell = ({
  role = 'dialog',
  elevated = false,
  panelClassName,
  onDismiss,
  children,
  ...name
}: Props) => {
  useOverlayDismiss(onDismiss)
  return (
    <div
      className={`fixed inset-0 ${elevated ? 'z-[130]' : 'z-[120]'} flex items-end justify-center bg-black/60 sm:items-center`}
      onClick={onDismiss}
    >
      <div
        role={role}
        aria-modal="true"
        {...name}
        onClick={(event) => event.stopPropagation()}
        className={`panel-floating ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  )
}
