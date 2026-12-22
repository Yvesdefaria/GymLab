// F148.7 (Q3/Q7/Q11): ventanas emergentes de los días 1/60/80/87/90 y la de solo
// lectura del día 91. Textos exactos aprobados; el login lleva a la pantalla única
// (con motivo en solo lectura) y exportar no saca del solo lectura (Q9).
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, ButtonLink } from '@/components/ui/Button'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'
import { useExportMyData } from '@/hooks/useExportMyData'
import type { LegacyWindowState } from '@/domain/legacyWindow'
import type { LegacyPopupId } from '@/domain/legacyWindowNotices'

interface LegacyPopupHostProps {
  popup: LegacyPopupId
  window: LegacyWindowState
  onDismiss: () => void
}

export const LegacyPopupHost = ({ popup, window: windowState, onDismiss }: LegacyPopupHostProps) => {
  const { t } = useTranslation()
  const titleId = useId()
  const { exportMyData } = useExportMyData()
  useOverlayDismiss(onDismiss)

  const daysLeft = windowState.daysLeft ?? 0
  const isCountdown = popup === 'day60' || popup === 'day80' || popup === 'day87'
  const label = isCountdown
    ? t('legacy.countdown.label', { n: daysLeft })
    : popup === 'day1'
      ? t('legacy.day1.label')
      : popup === 'day90'
        ? t('legacy.day90.label')
        : t('legacy.day91.label')
  const title = isCountdown
    ? t('legacy.more.title')
    : popup === 'day1'
      ? t('legacy.day1.title')
      : popup === 'day90'
        ? t('legacy.day90.title')
        : t('legacy.day91.title')

  const loginTo = popup === 'readOnlyDay91'
    ? '/cuenta/iniciar-sesion?reason=readOnly'
    : '/cuenta/iniciar-sesion'

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={onDismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border-t border-gold/25 bg-bg px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-24px_60px_rgba(0,0,0,0.6)] sm:rounded-3xl"
      >
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.19em] text-accent-soft">
          {label}
        </p>
        <h2 id={titleId} className="mt-1 font-display text-xl font-normal tracking-wide text-fg">
          {title}
        </h2>

        {popup === 'day1' ? (
          <>
            <p className="mt-2 text-xs leading-relaxed text-muted">{t('legacy.day1.body1')}</p>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {t('legacy.day1.body2Before')}
              <strong className="font-semibold text-fg">{t('legacy.day1.body2Bold')}</strong>
              {t('legacy.day1.body2After')}
            </p>
          </>
        ) : isCountdown ? (
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {t('legacy.countdown.body', { n: daysLeft })}
          </p>
        ) : popup === 'day90' ? (
          <p className="mt-2 text-xs leading-relaxed text-muted">{t('legacy.day90.body')}</p>
        ) : (
          <p className="mt-2 text-xs leading-relaxed text-muted">{t('legacy.day91.body')}</p>
        )}

        <div className="mt-4 space-y-2">
          <ButtonLink
            to={loginTo}
            onClick={onDismiss}
            variant="primary"
            size="sm"
            className="w-full"
          >
            {t('legacy.cta.login')}
          </ButtonLink>
          {popup === 'day1' || isCountdown ? (
            <Button variant="outline" size="sm" className="w-full" onClick={onDismiss}>
              {popup === 'day1' ? t('legacy.cta.later') : t('legacy.cta.remindLater')}
            </Button>
          ) : (
            <button
              type="button"
              onClick={() => void exportMyData().catch(() => {})}
              className="inline-flex min-h-[44px] w-full items-center justify-center text-xs font-medium text-accent-soft underline-offset-2 hover:underline"
            >
              {t('legacy.cta.exportData')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
