// Calentamiento guiado a pantalla completa sobre la sesión. Escape o el back físico lo
// cierran; sin esto el back pedía salir del entreno que quedaba detrás (F160.F).
import { useTranslation } from 'react-i18next'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'
import { WarmupFlow } from './WarmupFlow'

export const WarmupOverlay = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation()
  useOverlayDismiss(onClose)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('warmup.title')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-bg/95 p-4"
    >
      <WarmupFlow onDone={onClose} />
    </div>
  )
}
