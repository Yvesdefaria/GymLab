// F148.7 (S7, Q7): host global de la ventana legacy. Muestra la ventana emergente
// pendiente (nunca en un entreno activo) y escucha las escrituras bloqueadas para
// navegar a la pantalla de login con el motivo de solo lectura.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'
import { useLegacyWindow } from '@/hooks/legacyWindowContext'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { LegacyPopupHost } from './LegacyPopupHost'

export const LegacyWindowHost = () => {
  const value = useLegacyWindow()
  const navigate = useNavigate()
  const hasActiveWorkout = useActiveWorkoutStore((s) => s.startedAt !== null)

  useEffect(() => {
    const onBlocked = () => navigate('/cuenta/iniciar-sesion?reason=readOnly')
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, onBlocked)
    return () => window.removeEventListener(READ_ONLY_BLOCKED_EVENT, onBlocked)
  }, [navigate])

  if (!value || !value.loaded || hasActiveWorkout || !value.popup) return null
  return (
    <LegacyPopupHost
      popup={value.popup}
      window={value.window}
      onDismiss={value.dismissPopup}
    />
  )
}
