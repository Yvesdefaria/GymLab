// Hook delgado del reset de fábrica (112.1) + F148.8: expone busy/error, el motivo
// de bloqueo de la subida y la segunda confirmación de otra cuenta sin subir.
import { useCallback, useRef, useState } from 'react'
import { resetAllStores } from '@/store/resetStores'
import {
  defaultDeps,
  runFactoryReset,
  type FactoryResetBlockedReason,
} from '@/data/maintenance/reset'
import { pendingResetNames } from '@/data/maintenance/resetStorage'

export const useFactoryReset = () => {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [blockedReason, setBlockedReason] = useState<FactoryResetBlockedReason | null>(null)
  const [needsOtherAccountsConfirm, setNeedsOtherAccountsConfirm] = useState(false)
  // Un reset anterior dejó algo sin borrar; solo cambia al arrancar.
  const [hasPendingWipe] = useState(() => pendingResetNames().length > 0)
  // Doble toque: el ref corta el segundo disparo antes de que React actualice busy.
  const inFlight = useRef(false)

  const clearError = useCallback(() => {
    setError(false)
    setBlockedReason(null)
    setNeedsOtherAccountsConfirm(false)
  }, [])

  const cancelOtherAccounts = useCallback(() => {
    setNeedsOtherAccountsConfirm(false)
  }, [])

  const run = useCallback(async (confirmOtherAccounts = false) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError(false)
    setBlockedReason(null)
    try {
      // Si sale bien, performFactoryReset recarga la app y este estado se descarta.
      const result = await runFactoryReset(
        { ...defaultDeps, resetStores: resetAllStores },
        confirmOtherAccounts ? { confirmOtherAccounts: true } : undefined,
      )
      if (result.status === 'blocked') {
        setBlockedReason(result.reason)
        setNeedsOtherAccountsConfirm(false)
        setBusy(false)
        inFlight.current = false
        return
      }
      if (result.status === 'needs-confirmation') {
        setNeedsOtherAccountsConfirm(true)
        setBusy(false)
        inFlight.current = false
        return
      }
      // Éxito: el reload descarta el estado; se mantiene busy hasta recargar.
      setNeedsOtherAccountsConfirm(false)
    } catch {
      // La transacción es atómica: no se borró nada a medias y se puede reintentar.
      setError(true)
      setBusy(false)
      inFlight.current = false
    }
  }, [])

  return {
    run,
    busy,
    error,
    blockedReason,
    needsOtherAccountsConfirm,
    clearError,
    cancelOtherAccounts,
    hasPendingWipe,
  }
}
