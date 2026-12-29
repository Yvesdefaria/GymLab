// F148.7: estado de la ventana legacy para el provider (única lectura de cohorte y
// único punto que sincroniza la guardia de solo lectura con la fase calculada).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { STORAGE_KEYS } from '@/contracts/storage'
import { setReadOnlyReason, type ReadOnlyContext } from '@/data/readOnlyGuard'
import { NO_LEGACY_WINDOW, readLegacyWindowState } from '@/data/readOnlyLegacyWindow'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { checkAccountServer, type AccountServerStatus } from '@/data/accountServerCheck'
import { legacyGraceToday, readLegacyGraceFirstFailure, recordLegacyGraceFailure } from '@/data/legacyGrace'
import type { LegacyWindowState } from '@/domain/legacyWindow'
import { legacyGraceState } from '@/domain/legacyWindowGrace'
import {
  legacyPopupForWindow,
  markLegacyPopupSeen,
  parseSeenLegacyPopups,
  type LegacyPopupId,
} from '@/domain/legacyWindowNotices'
import type { LegacyWindowValue } from './legacyWindowContext'

export interface LegacyWindowProviderInput {
  state?: LegacyWindowState
  // Por defecto pregunta al servidor real; con `state` inyectado solo si se pasa uno.
  checkServer?: () => Promise<AccountServerStatus>
}

const readSeen = (): LegacyPopupId[] => {
  try {
    return parseSeenLegacyPopups(localStorage.getItem(STORAGE_KEYS.legacyPopupsSeen))
  } catch {
    return []
  }
}

const writeSeen = (seen: readonly LegacyPopupId[]): void => {
  try {
    localStorage.setItem(STORAGE_KEYS.legacyPopupsSeen, JSON.stringify(seen))
  } catch {
    // Storage bloqueado: la ventana se recuerda en memoria durante esta sesión.
  }
}

export const useLegacyWindowProvider = ({
  state,
  checkServer = state ? undefined : checkAccountServer,
}: LegacyWindowProviderInput = {}): LegacyWindowValue | null => {
  const [windowState, setWindowState] = useState<LegacyWindowState | null>(state ?? null)
  const [seen, setSeen] = useState<LegacyPopupId[]>(() => readSeen())
  // S5: la guardia decide con el inicio del entreno activo (persistido en el store)
  // si ese entreno empezó antes del solo lectura y puede terminar.
  const activeWorkoutStartedAt = useActiveWorkoutStore((s) => s.startedAt)

  useEffect(() => {
    if (state) {
      setWindowState(state)
      return
    }
    let cancelled = false
    void readLegacyWindowState()
      .then((next) => {
        if (!cancelled) setWindowState(next)
      })
      .catch(() => {
        if (!cancelled) setWindowState(NO_LEGACY_WINDOW)
      })
    return () => {
      cancelled = true
    }
  }, [state])

  const [firstFailure, setFirstFailure] = useState<string | null>(() => readLegacyGraceFirstFailure())
  const windowReadOnly = windowState?.phase === 'readOnly'
  const needsCheck = windowReadOnly && firstFailure === null && checkServer !== undefined
  const [checked, setChecked] = useState(false)

  // Q5/Q8: desde el día 91 se comprueba una vez por arranque si el servidor responde.
  const checkServerRef = useRef(checkServer)
  checkServerRef.current = checkServer
  useEffect(() => {
    if (!needsCheck || checked) return
    let cancelled = false
    void checkServerRef.current?.().then((status) => {
      if (cancelled) return
      if (status === 'unreachable') setFirstFailure(recordLegacyGraceFailure())
      setChecked(true)
    })
    return () => {
      cancelled = true
    }
  }, [needsCheck, checked])

  const loaded = windowState !== null
  const grace = useMemo(
    () =>
      loaded && windowState
        ? legacyGraceState({
            window: windowState,
            firstFailureLocalDate: firstFailure,
            todayLocalDate: legacyGraceToday(),
          })
        : null,
    [loaded, windowState, firstFailure],
  )
  const isReadOnly = loaded && windowState.phase === 'readOnly' && grace === null

  // La guardia debe estar sincronizada antes de que corran los efectos de los hijos;
  // el efecto además la re-aplica tras el cleanup de StrictMode y la apaga al desmontar.
  // El contexto va por ref para que el cleanup solo corra al cambiar la fase (no al
  // empezar/terminar un entreno, que conserva el permiso de S5 ya aplicado).
  const readOnlyContext = useRef<ReadOnlyContext>({ readOnlyFrom: null, activeWorkoutStartedAt: null })
  readOnlyContext.current = {
    readOnlyFrom: windowState?.readOnlyFrom ?? null,
    activeWorkoutStartedAt,
  }
  // F149.2: motivo propio para que su limpieza no apague el de sesión vencida.
  if (loaded) setReadOnlyReason('legacy-window', isReadOnly, readOnlyContext.current)
  useEffect(() => {
    if (!loaded) return
    setReadOnlyReason('legacy-window', isReadOnly, readOnlyContext.current)
    return () => setReadOnlyReason('legacy-window', false)
  }, [loaded, isReadOnly])

  const popup = useMemo(() => {
    // Mientras se consulta el servidor no se anuncia un solo lectura que quizá no toque.
    if (!loaded || !windowState || grace || (needsCheck && !checked)) return null
    const due = legacyPopupForWindow(windowState)
    return due && !seen.includes(due) ? due : null
  }, [loaded, windowState, grace, seen, needsCheck, checked])

  const dismissPopup = useCallback(() => {
    if (!popup) return
    setSeen((current) => {
      const next = markLegacyPopupSeen(current, popup)
      writeSeen(next)
      return next
    })
  }, [popup])

  const retryGrace = useCallback(
    async () => (await checkServerRef.current?.()) === 'reachable',
    [],
  )

  const reportServerFailure = useCallback(() => {
    if (windowReadOnly) setFirstFailure(recordLegacyGraceFailure())
  }, [windowReadOnly])

  if (!loaded || !windowState) return null
  return {
    loaded: true,
    window: windowState,
    isReadOnly,
    graceDaysLeft: grace?.daysLeft ?? null,
    popup,
    dismissPopup,
    retryGrace,
    reportServerFailure,
  }
}
