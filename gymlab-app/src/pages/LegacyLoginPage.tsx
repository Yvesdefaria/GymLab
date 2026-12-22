// F148.7 (Q7) + F148.4 T2: pantalla única de iniciar sesión con motivo opcional.
// El flujo real (enlace por correo, aviso de cuenta nueva, cooldown) vive en LoginFlow;
// exportar mis datos sigue disponible y no saca del solo lectura (Q9).
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { AppHeader } from '@/components/layout/AppHeader'
import { BackLink } from '@/components/ui/BackLink'
import { LoginFlow } from '@/components/account/LoginFlow'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { useExportMyData } from '@/hooks/useExportMyData'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

export const LegacyLoginPage = () => {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const location = useLocation()
  const { exportMyData } = useExportMyData()
  const hasActiveWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)

  if (!accountsUiEnabled()) return <Navigate to="/" replace />
  // S7: el login nunca se muestra durante un entreno activo.
  if (hasActiveWorkout) return <Navigate to="/entrenamiento/active" replace />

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
        <LoginFlow />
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
