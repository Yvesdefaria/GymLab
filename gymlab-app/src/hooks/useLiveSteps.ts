// Estado del widget en vivo para Ajustes › Permisos (F135.5): consulta el puente nativo,
// lo re-consulta al volver a la app y expone activar/desactivar. La política —pedir el
// permiso de actividad física solo si falta— vive acá, no en el plugin.
import { useCallback, useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { openAppDetailsSettings } from '@/data/appSettings'
import {
  LIVE_STEPS_UNAVAILABLE,
  disableLiveSteps,
  enableLiveSteps,
  getLiveStepsPermissionState,
  getLiveStepsStatus,
  requestLiveStepsPermission,
  type LiveStepsStatus,
} from '@/data/liveStepsBridge'

export const useLiveSteps = () => {
  const [status, setStatus] = useState<LiveStepsStatus>(LIVE_STEPS_UNAVAILABLE)
  const [working, setWorking] = useState(false)

  const refresh = useCallback(async () => {
    setStatus(await getLiveStepsStatus())
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Al volver del diálogo del sistema o de Ajustes el estado pudo cambiar: re-chequear.
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [refresh])

  // Activar = permiso (si falta) y después encender. Si el usuario deniega el permiso,
  // no se llama a enable: el estado denegado es el que se muestra. F135.10 (S11): solo
  // si el permiso ya estaba bloqueado de forma permanente (`denied`) se abren los
  // ajustes de la app, sin pedir ni encender; en la primera negativa no se abre nada.
  const activate = useCallback(async (): Promise<LiveStepsStatus> => {
    setWorking(true)
    try {
      const current = await getLiveStepsStatus()
      if (!current.permission && (await getLiveStepsPermissionState()) === 'denied') {
        setStatus(current)
        await openAppDetailsSettings()
        return current
      }
      const allowed = current.permission ? current : await requestLiveStepsPermission()
      if (!allowed.permission) {
        setStatus(allowed)
        return allowed
      }
      const next = await enableLiveSteps()
      setStatus(next)
      return next
    } finally {
      setWorking(false)
    }
  }, [])

  // Desactivar detiene el servicio y las transiciones; queda el refresco de 15–30 min.
  const deactivate = useCallback(async (): Promise<LiveStepsStatus> => {
    setWorking(true)
    try {
      const next = await disableLiveSteps()
      setStatus(next)
      return next
    } finally {
      setWorking(false)
    }
  }, [])

  return { ...status, working, activate, deactivate, refresh }
}
