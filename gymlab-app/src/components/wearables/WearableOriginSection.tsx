// Origen de los datos del reloj: etiqueta real del paquete, última
// actualización y acceso a los permisos de Health Connect.
import { useTranslation } from 'react-i18next'
import type { AppLanguage } from '@/contracts/language'
import { toLocalDateStr } from '@/domain/dates'
import { formatDate } from '@/lib/intl'
import { LIVE_HEART_RATE_SOURCE } from '@/domain/liveHeartRate'
import { Button } from '@/components/ui/Button'

type Props = {
  sourceLabel: string | null
  lastUpdatedAt: string | null
  onOpenPermissions: () => void
}

export const WearableOriginSection = ({ sourceLabel, lastUpdatedAt, onOpenPermissions }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage

  const displaySourceLabel =
    sourceLabel === LIVE_HEART_RATE_SOURCE ? t('wearables.sourceBluetooth') : sourceLabel

  const updatedLabel = (() => {
    if (!lastUpdatedAt) return t('wearables.neverUpdated')
    const date = new Date(lastUpdatedAt)
    if (Number.isNaN(date.getTime())) return t('wearables.neverUpdated')
    const time = formatDate(date, lang, { hour: '2-digit', minute: '2-digit' })
    if (toLocalDateStr(date) === toLocalDateStr()) {
      return t('wearables.updatedToday', { time })
    }
    const day = formatDate(date, lang, { day: 'numeric', month: 'short' })
    return t('wearables.updatedOn', { date: day, time })
  })()

  return (
    <section className="border-t border-border/40 pt-4">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
        {t('wearables.originTitle')}
      </h2>
      <div className="mt-1 flex min-h-[52px] items-center justify-between gap-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-sm text-fg">
            {displaySourceLabel ?? t('wearables.originUnknown')}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">{updatedLabel}</p>
        </div>
        <Button variant="outline" size="sm" onClick={onOpenPermissions}>
          {t('wearables.permissions')}
        </Button>
      </div>
    </section>
  )
}
