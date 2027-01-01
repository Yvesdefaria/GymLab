// F150 U7: proveedor del vínculo de datos del teléfono. Corre el motor en segundo
// plano cuando hay una sesión con datos anónimos pendientes y expone el estado
// tipado y las acciones a la UI (sin UI propia en T1).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { ACTIVE_ACCOUNT_STORAGE_KEY, bootAccountId, writeActiveAccountId } from '@/data/activeAccount'
import { readActiveAccountId } from '@/data/activeAccount'
import { activeSyncDb } from '@/data/sync/statusSource'
import { requestSyncNow } from '@/data/sync/statusBus'
import {
  chooseLegacyLink,
  cancelLegacyLink,
  ensureLegacyLinkJournal,
  retryLegacyLink,
  runLegacyLinkStep,
  runLegacyLinkUntilSettled,
  type LegacyLinkEngineDeps,
} from '@/data/legacyLink/engine'
import { readLegacyLinkJournal, subscribeLegacyLinkJournal } from '@/data/legacyLink/journal'
import {
  buildLegacyLinkView,
  EMPTY_LEGACY_LINK_VIEW,
  readLegacyLinkLiveState,
  type LegacyLinkLiveState,
  type LegacyLinkView,
} from '@/data/legacyLink/view'
import { readAnonCounts } from '@/data/legacyLink/anonDb'
import { ensureEnLinkCopy } from '@/i18n/linkCopy'
import { useAuth } from './authContext'
import { LegacyLinkContext, type LegacyLinkContextValue } from './legacyLinkContext'
import { LinkCoverContext } from './linkCoverContext'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import {
  isPostPointOfNoReturnPhase,
  shouldCoverLegacyLinkApp,
  shouldReturnToAnonAfterLinkFailure,
  type LegacyLinkDecision,
} from '@/domain/legacyLink'

const EMPTY_LIVE: LegacyLinkLiveState = {
  progress: null,
  initialPullActive: false,
  bootstrapLive: 0,
  bootstrapFailed: 0,
  seedingReady: false,
}

const EMPTY_VIEW: LegacyLinkView = EMPTY_LEGACY_LINK_VIEW

const defaultReload = (): void => {
  try {
    // Tras decidir se abre la cuenta en «Más»: la hoja de guardado y la línea de
    // estado (Subiendo tus datos) viven ahí.
    if (typeof window !== 'undefined' && window.location) window.location.replace('/mas')
  } catch {
    // Entorno sin navegación (pruebas).
  }
}

const defaultOnline = (): boolean => {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false
  } catch {
    return true
  }
}

export const LegacyLinkProvider = ({ children }: { children: ReactNode }) => {
  const auth = useAuth()
  const userId = auth.session?.userId.toLowerCase() ?? null
  const enabled = accountsUiEnabled()
  const [view, setView] = useState<LegacyLinkView>(EMPTY_VIEW)
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const [hydratedAccount, setHydratedAccount] = useState<string | null>(null)
  const returningToAnonRef = useRef(false)
  const sessionRef = useRef(auth.session)
  sessionRef.current = auth.session
  const signOutRef = useRef(auth.signOut)
  signOutRef.current = auth.signOut

  const live = useLiveQuery(async () => {
    if (!enabled) return EMPTY_LIVE
    try {
      return await readLegacyLinkLiveState(activeSyncDb())
    } catch {
      return EMPTY_LIVE
    }
  }, [enabled, userId, tick]) ?? EMPTY_LIVE

  const engineDeps = useCallback(
    (overrides: Partial<LegacyLinkEngineDeps> = {}): LegacyLinkEngineDeps => ({
      accountId: userId ?? '',
      db: activeSyncDb(),
      storage: undefined,
      isOnline: defaultOnline,
      getSession: async () => {
        if (sessionRef.current) return sessionRef.current
        const { authRepo } = await import('@/data/repositories/authRepo')
        return authRepo.getSession()
      },
      triggerUpload: () => requestSyncNow(),
      signOut: async () => {
        await signOutRef.current()
      },
      ...overrides,
    }),
    [userId],
  )

  const refresh = useCallback(async (): Promise<void> => {
    if (!userId) {
      setView(EMPTY_VIEW)
      return
    }
    try {
      const liveState = await readLegacyLinkLiveState(activeSyncDb())
      const next = await buildLegacyLinkView(userId, liveState)
      setView(next)
    } catch {
      setView(EMPTY_VIEW)
    }
  }, [userId])

  // Copy EN del vínculo en chunk diferido (no engorda el locale EN presupuestado).
  useEffect(() => {
    if (!enabled) return
    void ensureEnLinkCopy().catch(() => {})
  }, [enabled])

  // Suscripción a cambios del diario (otra pestaña, applySession, acciones).
  useEffect(() => {
    if (!enabled) return
    return subscribeLegacyLinkJournal(() => {
      setTick((value) => value + 1)
    })
  }, [enabled])

  // Sesión nueva con datos anónimos: crea/retoma el diario y refresca la vista.
  useEffect(() => {
    if (!enabled || !auth.booted || !userId) {
      setView(EMPTY_VIEW)
      setHydratedAccount(null)
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const journal = await readLegacyLinkJournal(userId)
        if (!journal && readActiveAccountId() === null) {
          const counts = await readAnonCounts()
          if (counts.hasData) {
            await ensureLegacyLinkJournal(userId, new Date())
          }
        }
      } catch {
        // Sin diario legible: la vista queda en idle.
      }
      if (cancelled) return
      await refresh()
      if (!cancelled) setHydratedAccount(userId)
    })()
    return () => {
      cancelled = true
    }
  }, [enabled, auth.booted, userId, refresh, tick])

  useEffect(() => {
    if (!enabled || !userId) return
    void refresh()
  }, [enabled, userId, live, refresh, tick])

  // F150 U7 (L6): un fallo con decisión anterior a `linked` vuelve a la base anónima:
  // la persona ve sus datos de siempre y nada de la base de la cuenta.
  const onAccountDb = enabled && userId !== null && bootAccountId() === userId
  const coverJournal = shouldCoverLegacyLinkApp(view.journal)
  const activeWorkout = useActiveWorkoutStore((state) => state.startedAt !== null)
  const coversApp = onAccountDb && !activeWorkout && (hydratedAccount !== userId || coverJournal)

  useEffect(() => {
    if (!onAccountDb || !shouldReturnToAnonAfterLinkFailure(view.journal)) return
    if (returningToAnonRef.current) return
    returningToAnonRef.current = true
    try {
      writeActiveAccountId(null)
    } catch {
      // Sin storage: la recarga siguiente vuelve a abrir la anónima si el id no quedó.
    }
    defaultReload()
  }, [onAccountDb, view.journal])

  // Otra pestaña cambió la cuenta activa: esta pestaña debe abrir la misma base.
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    const onStorage = (event: StorageEvent) => {
      if (event.key !== ACTIVE_ACCOUNT_STORAGE_KEY) return
      const next = event.newValue ? event.newValue.toLowerCase() : null
      if (next === bootAccountId()) return
      try {
        window.location.reload()
      } catch {
        // Entorno de pruebas sin navegación.
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [enabled])

  // Un solo paso del motor a la vez: mientras el encolado de la primera subida corre,
  // cada lote escribe el progreso en `syncState` y la liveQuery re-dispara este efecto;
  // sin este candado se lanzaban encolados concurrentes (el total se pisaba y la subida
  // parecía colgarse). Al terminar se refresca la vista y se re-evalúa una vez.
  const engineRunningRef = useRef(false)
  const resumeRequestedRef = useRef<string>('')
  const runEngine = useCallback(
    async (mode: 'settle' | 'step'): Promise<void> => {
      if (engineRunningRef.current) return
      engineRunningRef.current = true
      try {
        if (mode === 'settle') await runLegacyLinkUntilSettled(engineDeps())
        else await runLegacyLinkStep(engineDeps())
        await refresh()
      } finally {
        engineRunningRef.current = false
        setTick((value) => value + 1)
      }
    },
    [engineDeps, refresh],
  )

  // Avanza el motor cuando corresponde (sonda automática y resumen tras recarga).
  const runKeyRef = useRef<string>('')
  useEffect(() => {
    if (!enabled || !userId || !view.journal) return
    const phase = view.journal.phase
    const decision = view.journal.decision
    const activeAccount = bootAccountId()
    const onAccountDb = activeAccount === userId
    // En la base de la cuenta el seed escribe catálogo/filas por defecto: si el motor
    // corre a la vez, la verificación de recuentos de la unión ve filas de más y falla.
    if (onAccountDb && !live.seedingReady) return
    const key = [
      phase,
      decision ?? '',
      view.journal.probe?.status ?? '',
      view.journal.retryAt ?? '',
      view.journal.retryCount ?? '',
      view.progress?.uploaded ?? '',
      view.progress?.total ?? '',
      live.bootstrapLive,
      live.bootstrapFailed,
      onAccountDb ? 'account' : 'anon',
    ].join('|')
    if (runKeyRef.current === key && phase !== 'uploading') return
    runKeyRef.current = key

    const shouldProbe =
      phase === 'undecided' || (phase === 'probing' && view.journal.probe?.status !== 'ok')
    if (shouldProbe && !onAccountDb) {
      if (!engineRunningRef.current) void runEngine('settle')
      return
    }
    if (
      onAccountDb &&
      (phase === 'copying' ||
        phase === 'downloading' ||
        phase === 'merging' ||
        phase === 'linked' ||
        phase === 'emptied' ||
        phase === 'uploading')
    ) {
      if (phase === 'uploading' && view.progress && view.progress.uploaded >= view.progress.total && view.progress.total > 0) {
        if (!engineRunningRef.current) void runEngine('step')
        return
      }
      if (phase === 'uploading' && view.journal.upload?.enqueuedAt !== undefined && view.progress && !view.progress.done) {
        // Reanudación tras cerrar o reabrir: pide un ciclo una sola vez por encolado.
        // Repetirlo en cada cambio reactivo de progreso/outbox saltaba el backoff y
        // agotaba los intentos durante un 503; reintentos y conexión los agenda el
        // programador. Si el encolado se rehace (nuevo enqueuedAt) se vuelve a pedir.
        const resumeKey = `${userId}|${view.journal.upload.enqueuedAt}`
        if (resumeRequestedRef.current !== resumeKey) {
          resumeRequestedRef.current = resumeKey
          engineDeps().triggerUpload?.(userId)
        }
        return
      }
      if (!engineRunningRef.current) void runEngine('settle')
    }
  }, [enabled, userId, view, live, engineDeps, refresh, runEngine])

  // F150 U7 T4b (S14): después del punto sin retorno lo que falta se completa solo,
  // también al volver a abrir, con un temporizador de espera creciente.
  useEffect(() => {
    if (!enabled || !userId) return
    const journal = view.journal
    if (!journal || !journal.retryAt || !isPostPointOfNoReturnPhase(journal.phase)) return
    const at = Date.parse(journal.retryAt)
    if (!Number.isFinite(at)) return
    const delay = Math.max(0, Math.min(at - Date.now(), 30_000))
    const id = setTimeout(() => setTick((value) => value + 1), delay)
    return () => clearTimeout(id)
  }, [enabled, userId, view.journal])

  const switchToAccount = useCallback(() => {
    if (!userId) return
    try {
      writeActiveAccountId(userId)
    } catch {
      // Id inválido: no se cambia la base activa.
      return
    }
    defaultReload()
  }, [userId])

  const probeNow = useCallback(async (): Promise<void> => {
    if (!userId) return
    setBusy(true)
    try {
      const journal = await readLegacyLinkJournal(userId)
      if (!journal) {
        const counts = await readAnonCounts()
        if (counts.hasData) await ensureLegacyLinkJournal(userId, new Date())
      } else if (journal.phase === 'failed' && !journal.decision) {
        await retryLegacyLink(engineDeps())
      }
      await runLegacyLinkUntilSettled(engineDeps())
      await refresh()
      setTick((value) => value + 1)
    } finally {
      setBusy(false)
    }
  }, [userId, engineDeps, refresh])

  const choose = useCallback(
    async (decision: LegacyLinkDecision): Promise<{ ok: boolean; errorCode?: string }> => {
      if (!userId) return { ok: false, errorCode: 'server' }
      setBusy(true)
      try {
        const result = await chooseLegacyLink(engineDeps(), decision)
        if (result.ok) {
          switchToAccount()
        } else {
          await refresh()
        }
        return result.ok
          ? { ok: true }
          : { ok: false, ...(result.errorCode ? { errorCode: result.errorCode } : {}) }
      } finally {
        setBusy(false)
      }
    },
    [userId, engineDeps, refresh, switchToAccount],
  )

  const cancel = useCallback(async (): Promise<void> => {
    if (!userId) return
    setBusy(true)
    try {
      await cancelLegacyLink(engineDeps())
      await refresh()
    } finally {
      setBusy(false)
    }
  }, [userId, engineDeps, refresh])

  const retry = useCallback(async (): Promise<void> => {
    if (!userId) return
    setBusy(true)
    try {
      await retryLegacyLink(engineDeps())
      if (bootAccountId() === userId) {
        await runLegacyLinkUntilSettled(engineDeps())
      } else {
        const journal = await readLegacyLinkJournal(userId)
        if (journal && journal.phase === 'probing') {
          await runLegacyLinkUntilSettled(engineDeps())
        } else if (journal?.decision) {
          // Fallo previo a `linked`: se vuelve a la base de la cuenta para continuar.
          switchToAccount()
          return
        }
      }
      await refresh()
      setTick((value) => value + 1)
    } finally {
      setBusy(false)
    }
  }, [userId, engineDeps, refresh, switchToAccount])

  const hydrated = userId !== null && hydratedAccount === userId
  const value = useMemo<LegacyLinkContextValue>(
    () => ({
      view,
      busy,
      coversApp,
      hydrated,
      actions: { refresh, probeNow, choose, cancel, retry },
    }),
    [view, busy, coversApp, hydrated, refresh, probeNow, choose, cancel, retry],
  )
  const coverValue = useMemo(() => ({ coversApp, hydrated }), [coversApp, hydrated])

  return (
    <LinkCoverContext.Provider value={coverValue}>
      <LegacyLinkContext.Provider value={value}>{children}</LegacyLinkContext.Provider>
    </LinkCoverContext.Provider>
  )
}
