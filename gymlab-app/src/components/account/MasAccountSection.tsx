// F148.4 T2 (S3, S6): bloque de cuenta en «Más». Muestra correo y método siempre que
// haya sesión; «Cerrar sesión» pide confirmación y vuelve a la base anónima sin borrar
// datos (lo hace el provider al aplicar la sesión nula). Sin sesión ofrece «Iniciar sesión».
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { LogIn } from 'lucide-react'
import { ConfirmSheet } from '@/components/ui/ConfirmSheet'
import { useAuth } from '@/hooks/authContext'
import { SyncStatusLine } from './SyncStatusLine'
import { LegacyLinkSheet } from './LegacyLinkSheet'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

export const MasAccountSection = () => {
  const { t } = useTranslation()
  const { session, signOut } = useAuth()
  const hasActiveWorkout = useActiveWorkoutStore((state) => state.startedAt !== null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  if (!session) {
    return (
      <section className="mt-3 border-y border-border/40 py-1">
        <Link
          to="/cuenta/iniciar-sesion"
          className="flex min-h-[44px] items-center gap-2 text-xs font-semibold text-accent-soft"
        >
          <LogIn className="size-4" aria-hidden />
          {t('legacy.cta.login')}
        </Link>
      </section>
    )
  }

  const method = session.method === 'google' ? t('legacy.login.google') : t('legacy.login.email')

  const handleSignOut = async () => {
    if (busy) return
    setBusy(true)
    setError(false)
    try {
      await signOut()
      setConfirming(false)
    } catch {
      setError(true)
      setConfirming(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-3 border-y border-border/40 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-fg">
            {session.email ?? t('mas.cuenta')}
          </p>
          <p className="mt-0.5 text-[10px] text-muted">{method}</p>
        </div>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="min-h-[44px] shrink-0 rounded-xl border border-border px-3 text-xs font-medium text-fg"
        >
          {t('legacy.account.signOut')}
        </button>
      </div>
      <SyncStatusLine />
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {t('legacy.account.signOutError')}
        </p>
      )}
      {!hasActiveWorkout && <LegacyLinkSheet />}
      {confirming && (
        <ConfirmSheet
          title={t('legacy.account.confirmTitle')}
          message={t('legacy.account.confirmBody')}
          confirmLabel={t('legacy.account.signOut')}
          busy={busy}
          onCancel={() => {
            if (!busy) setConfirming(false)
          }}
          onConfirm={() => void handleSignOut()}
        />
      )}
    </section>
  )
}
