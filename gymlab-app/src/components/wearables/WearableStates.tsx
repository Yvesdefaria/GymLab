// Estados de carga, error de sync y permisos faltantes de la pantalla Reloj.
import { useTranslation } from 'react-i18next'
import { RefreshCw } from 'lucide-react'
import type { WearablePermissions } from '@/domain/wearables'
import { Button } from '@/components/ui/Button'

const eyebrow = 'text-[10px] font-semibold uppercase tracking-[0.2em] text-muted'
const rowClass =
  'flex min-h-[52px] items-center justify-between gap-3 border-t border-border/40 py-2 first:border-t-0'

export const WearableLoading = () => {
  const { t } = useTranslation()
  return (
    <p role="status" aria-live="polite" className="flex items-center gap-2 py-8 text-sm text-muted">
      <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
      {t('wearables.loading')}
    </p>
  )
}

export const WearableSyncError = ({ onRetry }: { onRetry: () => void }) => {
  const { t } = useTranslation()
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 border-y border-border/40 py-2.5"
    >
      <p className="min-w-0 text-[11px] leading-snug text-muted">{t('wearables.syncError')}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t('wearables.retry')}
      </Button>
    </div>
  )
}

const PERMISSION_ROWS: {
  key: keyof WearablePermissions
  label:
    | 'wearables.permHeartRate'
    | 'wearables.permSleep'
    | 'wearables.permRestingHeartRate'
    | 'wearables.permExercise'
    | 'wearables.permCalories'
}[] = [
  { key: 'heartRate', label: 'wearables.permHeartRate' },
  { key: 'sleep', label: 'wearables.permSleep' },
  { key: 'restingHeartRate', label: 'wearables.permRestingHeartRate' },
  { key: 'exercise', label: 'wearables.permExercise' },
  { key: 'calories', label: 'wearables.permCalories' },
]

export const WearableMissingPermissions = ({
  permissions,
  onGrant,
  onOpenHealthConnect,
  showOpen = true,
}: {
  permissions: WearablePermissions
  onGrant: () => void
  onOpenHealthConnect: () => void
  showOpen?: boolean
}) => {
  const { t } = useTranslation()
  const missing = PERMISSION_ROWS.filter((row) => !permissions[row.key])
  if (missing.length === 0) return null
  return (
    <section className="border-t border-border/40 pt-4">
      <h2 className={eyebrow}>{t('wearables.missingPermissions')}</h2>
      <ul className="mt-1">
        {missing.map((row) => {
          const label = t(row.label)
          return (
            <li key={row.key} className={rowClass}>
              <div className="min-w-0">
                <p className="text-sm text-fg">{label}</p>
                <p className="mt-0.5 text-[11px] text-warning">
                  {t('wearables.permissionMissing')}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                aria-label={t('wearables.grantPermission', { name: label })}
                onClick={onGrant}
              >
                {t('wearables.grant')}
              </Button>
            </li>
          )
        })}
      </ul>
      {showOpen && (
        <Button variant="outline" size="md" className="mt-3 w-full" onClick={onOpenHealthConnect}>
          {t('wearables.openHealthConnect')}
        </Button>
      )}
    </section>
  )
}
