// Efectos de guardia de la sesión: pantalla encendida, calentamiento inicial, aviso
// al cerrar el navegador y back físico con orden LIFO estable (Fase 160 T3, 07c H9).
import { useEffect, useRef } from 'react'
import { isNative } from '@/platform'
import { registerBackHandler } from '@/lib/backHandlers'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { useWakeLock } from '@/hooks/useSettings'
import type { SessionSummary } from './types'

export interface SessionGuardsInput {
  hasActiveSession: boolean
  keepScreenAwake: boolean
  confirmLeave: boolean
  confirmLeaveSession: boolean
  exercisesLength: number
  summary: SessionSummary | null
  setConfirmLeave: (value: boolean) => void
  setShowWarmup: (value: boolean) => void
}

export const useSessionGuards = ({
  hasActiveSession,
  keepScreenAwake,
  confirmLeave,
  confirmLeaveSession,
  exercisesLength,
  summary,
  setConfirmLeave,
  setShowWarmup,
}: SessionGuardsInput) => {
  // Sesión «viva» = iniciada, con ejercicios y sin resumen mostrado; mantiene pantalla encendida.
  useWakeLock(keepScreenAwake && hasActiveSession)

  // Muestra calentamiento guiado al inicio de la sesión (una vez por sesión: el flag persiste
  // en el store para no reabrirlo tras recargar o reentrar aunque se haya saltado/terminado).
  const warmupSeen = useActiveWorkoutStore((s) => s.warmupSeen)
  const markWarmupSeen = useActiveWorkoutStore((s) => s.markWarmupSeen)
  useEffect(() => {
    if (hasActiveSession && exercisesLength > 0 && !summary && !warmupSeen) {
      markWarmupSeen()
      setShowWarmup(true)
    }
  }, [hasActiveSession, exercisesLength, summary, warmupSeen, markWarmupSeen, setShowWarmup])

  // Avisa antes de cerrar/recargar el navegador si hay sesión en curso y la preferencia lo pide.
  useEffect(() => {
    if (!hasActiveSession || !confirmLeaveSession) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [hasActiveSession, confirmLeaveSession])

  // Estado fresco del guard en una ref: el handler se registra UNA sola vez para
  // conservar su lugar al fondo de la pila LIFO. Si dependiera de `confirmLeave`, al
  // abrirse el sheet de confirmación se re-registraría arriba y se comería el back que
  // debe cerrar ese sheet (F134/T1, R3-session-stack-reorder).
  const backGuardRef = useRef({
    hasActiveSession,
    confirmLeave,
    confirmOnLeave: confirmLeaveSession,
  })
  useEffect(() => {
    backGuardRef.current = {
      hasActiveSession,
      confirmLeave,
      confirmOnLeave: confirmLeaveSession,
    }
  }, [hasActiveSession, confirmLeave, confirmLeaveSession])

  useEffect(() => {
    if (!isNative()) return
    return registerBackHandler(() => {
      const guard = backGuardRef.current
      // Con el sheet abierto, no navegar: forzar una decisión explícita.
      if (guard.confirmLeave) return true
      if (guard.hasActiveSession && guard.confirmOnLeave) {
        setConfirmLeave(true)
        return true
      }
      return false
    })
  }, [setConfirmLeave])
}
