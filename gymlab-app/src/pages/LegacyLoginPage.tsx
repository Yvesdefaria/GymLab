// F148.7 (Q7): pantalla única de iniciar sesión con motivo opcional (borrador hasta 148.4).
// Los proveedores quedan deshabilitados como placeholder; exportar mis datos ya funciona
// y no saca del solo lectura (Q9).
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { AppHeader } from '@/components/layout/AppHeader'
import { BackLink } from '@/components/ui/BackLink'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { useExportMyData } from '@/hooks/useExportMyData'

const providerButtonClass =
  'flex min-h-[48px] w-full items-center justify-center rounded-xl border border-border bg-bg-elevated px-4 text-sm font-medium text-fg disabled:opacity-50'

export const LegacyLoginPage = () => {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const location = useLocation()
  const { exportMyData } = useExportMyData()

  if (!accountsUiEnabled()) return <Navigate to="/" replace />

  const stateReason = (location.state as { reason?: string } | null)?.reason
  const reason = params.get('reason') ?? stateReason
  const isReadOnlyReason = reason === 'readOnly'

  return (
    <div>
      <AppHeader title={t('legacy.login.title')} />
      <div className="mx-auto w-full max-w-xl px-4 pb-10">
        <BackLink to="/mas" />
        {isReadOnlyReason && (
          <p
            role="status"
            className="mt-3 rounded-xl border border-cta/40 bg-cta/10 px-3 py-2 text-xs leading-relaxed text-accent-soft"
          >
            {t('legacy.login.reasonReadOnly')}
          </p>
        )}
        <div className="mt-4 space-y-3">
          <button type="button" disabled className={providerButtonClass}>
            {t('legacy.login.google')}
          </button>
          <button type="button" disabled className={providerButtonClass}>
            {t('legacy.login.apple')}
          </button>
          <button type="button" disabled className={providerButtonClass}>
            {t('legacy.login.email')}
          </button>
        </div>
        <button
          type="button"
          onClick={() => void exportMyData().catch(() => {})}
          className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center text-xs font-medium text-accent-soft underline-offset-2 hover:underline"
        >
          {t('legacy.cta.exportData')}
        </button>
      </div>
    </div>
  )
}
