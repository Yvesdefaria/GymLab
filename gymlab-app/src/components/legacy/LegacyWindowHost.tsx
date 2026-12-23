// F148.7 (S7, Q7): host global de la ventana legacy. Muestra la ventana emergente
// pendiente (nunca en un entreno activo) y escucha las escrituras bloqueadas para
// navegar a la pantalla de login con el motivo de solo lectura.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'
import { useLegacyWindow } from '@/hooks/legacyWindowContext'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { LegacyPopupHost } from './LegacyPopupHost'

const BLOCKED_TOAST_MS = 4000

export const LegacyWindowHost = () => {
  const { t } = useTranslation()
  const value = useLegacyWindow()
  const navigate = useNavigate()
  const hasActiveWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)
  // F149.2: aviso breve cuando una escritura bloqueada ocurre en un entreno activo.
  const [blockedToast, setBlockedToast] = useState(false)
  const toastTimer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  useEffect(() => {
    const onBlocked = (event: Event) => {
      const reason = (event as CustomEvent<{ reason?: string }>).detail?.reason
      if (reason === 'session-expired') {
        // S7: con un entreno en curso no se saca al usuario de la sesión (el aviso de
        // «Más» está oculto ahí): se queda donde está y ve un aviso breve en su lugar.
        if (useActiveWorkoutStore.getState().startedAt !== null) {
          setBlockedToast(true)
          if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
          toastTimer.current = window.setTimeout(() => setBlockedToast(false), BLOCKED_TOAST_MS)
          return
        }
        // F149.2: con la sesión vencida no se manda al login (ya hay sesión): el aviso
        // y «Reconectar» viven en «Más».
        navigate('/mas')
        return
      }
      navigate('/cuenta/iniciar-sesion?reason=readOnly')
    }
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, onBlocked)
    return () => window.removeEventListener(READ_ONLY_BLOCKED_EVENT, onBlocked)
  }, [navigate])

  return (
    <>
      {!value || !value.loaded || hasActiveWorkout || !value.popup ? null : (
        <LegacyPopupHost
          popup={value.popup}
          window={value.window}
          onDismiss={value.dismissPopup}
        />
      )}
      {blockedToast && (
        <div
          role="status"
          data-testid="read-only-blocked-toast"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto w-fit max-w-[90vw] rounded-xl bg-bg-elevated px-4 py-2 text-center text-xs text-fg shadow-lg"
        >
          {t('cuenta.session.blockedDuringWorkout')}
        </div>
      )}
    </>
  )
}
