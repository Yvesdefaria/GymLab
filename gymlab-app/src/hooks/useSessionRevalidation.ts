// F149.2 (S6): estado de validez de la sesión de cuenta y su revalidación online.
// - La ventana de 30 días se mide con el reloj monótono (observeNow) y la última
//   validación confirmada por el servidor (data/sessionRevalidation).
// - Revalida al arrancar con sesión, al volver a primer plano (adaptador de
//   plataforma en nativo, visibilitychange en web) y al recuperar la conexión.
// - Sin red no se intenta ni se cierra nada; un error definitivo lo maneja authRepo
//   (y el provider devuelve la sesión a null).
// - Vencida: aplica el motivo `session-expired` de la guardia única de solo lectura,
//   con la exención del entreno en curso (S7).
import { useCallback, useEffect, useRef, useState } from 'react'
import { AuthError } from '@/domain/auth'
import { sessionValidity } from '@/domain/sessionValidity'
import { observeNow } from '@/data/sessionClock'
import { isAutoRevalidationDue, readLastValidatedAt } from '@/data/sessionRevalidation'
import { setReadOnlyReason, type ReadOnlyContext } from '@/data/readOnlyGuard'
import { isNative, onAppStateChange } from '@/platform'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { useAuth } from './authContext'
import type { SessionRevalidateOutcome, SessionValidityValue } from './sessionValidityContext'

const TICK_MS = 60_000

const isOnline = (): boolean => {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false
  } catch {
    return true
  }
}

// Mismo criterio que AuthProvider: acepta AuthError o un error con el mismo código.
const isNetworkError = (error: unknown): boolean => {
  if (error instanceof AuthError) return error.code === 'network'
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'network'
  )
}

export const useSessionValidityProvider = (): SessionValidityValue | null => {
  const { session, booted, revalidateSession } = useAuth()
  const accountKey = session?.userId.toLowerCase() ?? null

  const [now, setNow] = useState<Date>(() => observeNow())
  // Última validación confirmada en esta sesión de la app (por cuenta); si no está,
  // se lee la marca del dispositivo.
  const [validatedByAccount, setValidatedByAccount] = useState<Record<string, string>>({})
  const [revalidating, setRevalidating] = useState(false)
  const inFlight = useRef<Promise<SessionRevalidateOutcome> | null>(null)
  // Últimos valores conocidos para decidir el throttle dentro de callbacks y efectos.
  const autoThrottle = useRef<{
    lastValidatedAt: string | null
    state: 'valid' | 'warning' | 'expired'
  }>({ lastValidatedAt: null, state: 'expired' })

  const lastValidatedAt = accountKey
    ? (validatedByAccount[accountKey] ?? readLastValidatedAt(accountKey))
    : null
  const validity = sessionValidity({ lastValidatedAt, now })
  autoThrottle.current = { lastValidatedAt, state: validity.state }

  const refreshNow = useCallback(() => setNow(observeNow()), [])

  // `manual` = acción «Reconectar» o estados warning/vencido; la automática respeta
  // el throttle de 12 h desde la última validación confirmada por el servidor.
  const attempt = useCallback(
    async (manual = false): Promise<SessionRevalidateOutcome | null> => {
      const key = accountKey
      if (!key) return 'signed-out'
      const observed = observeNow()
      const throttle = autoThrottle.current
      if (
        !manual &&
        throttle.state === 'valid' &&
        !isAutoRevalidationDue(throttle.lastValidatedAt, observed)
      ) {
        setNow(observed)
        return null
      }
      if (!isOnline()) {
        setNow(observed)
        return 'offline'
      }
      const pending = inFlight.current
      if (pending) return pending
      setRevalidating(true)
      const run = (async (): Promise<SessionRevalidateOutcome> => {
        try {
          const result = await revalidateSession()
          if (result.status === 'validated') {
            setValidatedByAccount((prev) => ({ ...prev, [key]: result.validatedAt }))
            autoThrottle.current = { lastValidatedAt: result.validatedAt, state: 'valid' }
            setNow(observeNow())
            return 'validated'
          }
          setValidatedByAccount((prev) => {
            if (!(key in prev)) return prev
            const next = { ...prev }
            delete next[key]
            return next
          })
          return 'signed-out'
        } catch (error) {
          // Fallo de red o del servidor: se conserva la sesión y la ventana tal cual.
          refreshNow()
          return isNetworkError(error) ? 'offline' : 'error'
        } finally {
          inFlight.current = null
          setRevalidating(false)
        }
      })()
      inFlight.current = run
      return run
    },
    [accountKey, revalidateSession, refreshNow],
  )

  const revalidate = useCallback(
    async (): Promise<SessionRevalidateOutcome> => (await attempt(true)) ?? 'validated',
    [attempt],
  )

  // Revalidación al arrancar y cada vez que cambia la cuenta activa (con throttle en
  // estado vigente; warning/vencido validan al instante).
  useEffect(() => {
    if (!booted || !accountKey) return
    void attempt(false)
  }, [booted, accountKey, attempt])

  // Primer plano y vuelta de la conexión. En nativo, appStateChange del adaptador;
  // en web, visibilitychange. El tick refresca la hora observada mientras la app está
  // abierta para cruzar los bordes de aviso/vencimiento sin reabrir.
  useEffect(() => {
    if (!accountKey) return
    const onForeground = () => {
      void attempt(false)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onForeground()
    }
    const onOnline = () => onForeground()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onOnline)
    const tick = window.setInterval(refreshNow, TICK_MS)
    let nativeListener: Promise<{ remove: () => Promise<void> | void } | null> | null = null
    if (isNative()) {
      nativeListener = onAppStateChange(({ isActive }) => {
        if (isActive) onForeground()
      }).catch(() => null)
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', onOnline)
      window.clearInterval(tick)
      if (nativeListener) void nativeListener.then((l) => l?.remove()).catch(() => undefined)
    }
  }, [accountKey, attempt, refreshNow])

  // La guardia única de solo lectura debe quedar sincronizada antes de que corran los
  // efectos de los hijos; el efecto la re-aplica y la apaga al desmontar.
  const activeWorkoutStartedAt = useActiveWorkoutStore((s) => s.startedAt)
  const expired = accountKey !== null && validity.state === 'expired'
  const guardContext = useRef<ReadOnlyContext>({
    activeWorkoutStartedAt: null,
    expiresAt: null,
  })
  guardContext.current = { activeWorkoutStartedAt, expiresAt: validity.expiresAt }
  setReadOnlyReason('session-expired', expired, guardContext.current)
  useEffect(() => {
    setReadOnlyReason('session-expired', expired, guardContext.current)
    return () => setReadOnlyReason('session-expired', false)
  }, [expired, validity.expiresAt])

  if (!accountKey) return null
  return {
    state: validity.state,
    daysLeft: validity.daysLeft,
    expiresAt: validity.expiresAt,
    revalidating,
    revalidate,
  }
}
