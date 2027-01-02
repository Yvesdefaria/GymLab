// F150 U6 (S1–S4): runner fino del programador de ciclos. Ejecuta la decisión
// pura de domain/syncSchedule, mantiene UN solo temporizador, escucha reconexión,
// primer plano y cambios de la outbox (liveQuery), y llama a runSyncCycle. Todos
// los listeners y el temporizador se limpian en stop() (cierre de sesión, cambio
// de cuenta, reset/restauración o desmontaje); un ciclo que termina después de
// stop() no escribe estado ni programa nada.
import { accountsUiEnabled } from '@/contracts/featureFlags'
import { compareSyncTimestamps, normalizeSyncTimestamp } from '@/domain/syncTimestamps'
import type { AuthSession } from '@/domain/auth'
import { isAccountDbName } from '@/domain/accountDb'
import { accountIdFromDbName, currentSyncTabId } from './runtime'
import type { SyncOutboxRow, SyncPushTransport, SyncStateRow } from '@/domain/sync'
import type { SyncPullTransport as PullTransport } from '@/domain/syncPull'
import {
  SYNC_DEFERRED_RETRY_MS,
  initialSyncSchedule,
  scheduleCycleDeferred,
  scheduleCycleFinished,
  scheduleCycleStarted,
  scheduleSyncTimer,
  scheduleSyncTrigger,
  type SyncScheduleDecision,
  type SyncScheduleState,
  type SyncScheduleTrigger,
} from '@/domain/syncSchedule'
import { earliestRetryAtMs, lastSyncAtMsOf } from '@/domain/syncStatus'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { currentSessionValidity } from '@/data/sessionRevalidation'
import { isNative, onAppStateChange } from '@/platform'
import { readLegacyLinkJournal } from '@/data/legacyLink/journal'
import { isBeforePointOfNoReturn } from '@/domain/legacyLink'
import { runSyncCycle, type SyncCycleResult } from './cycle'
import { watchOutboxLive } from './outboxWatch'
import { requeueFailedSyncRows } from './retryFailed'
import { readInitialPullHold, releaseInitialPullHold } from './initialPullHold'
import {
  clearSyncController,
  setSyncController,
  updateSyncController,
  type SyncController,
} from './statusBus'

export interface SyncSchedulerDeps {
  db: GymLabDB
  getSession: () => Promise<AuthSession | null>
  accountsEnabled?: () => boolean
  isOnline?: () => boolean
  isVisible?: () => boolean
  isActiveWorkout?: () => boolean
  isSessionValid?: () => boolean
  now?: () => Date
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (id: unknown) => void
  // Devuelve la suscripción a los cambios de la outbox (por defecto liveQuery).
  watchOutbox?: (onRows: (rows: SyncOutboxRow[]) => void) => () => void
  pushTransport?: SyncPushTransport
  pullTransport?: PullTransport
  // Solo pruebas: identifica la pestaña para retomar el lock de una recarga propia.
  tabId?: string
}

export interface SyncScheduler {
  start: () => void
  stop: () => void
  setActiveWorkout: (active: boolean) => void
  setSessionValid: (valid: boolean) => void
  syncNow: () => void
  retryFailed: () => Promise<void>
  isRunning: () => boolean
}

const defaultOnline = (): boolean => {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false
  } catch {
    return true
  }
}

const defaultVisible = (): boolean => {
  try {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden'
  } catch {
    return true
  }
}

// Firma de lo que solo cambia una escritura del usuario (captura o restauración):
// el envío lógico, la versión, la clave y la hora efectiva. Los cambios del propio
// sync (sent, superseded, intentos, nextAttemptAt, lastError) no la mueven.
// Firma de lo que solo cambia una escritura del usuario (captura o restauración):
// versión, hora efectiva, operación y borrado. Los cambios del propio sync (sent,
// superseded, intentos, nextAttemptAt, sendId, renacimientos internos) no la mueven.
const userSignatures = (rows: SyncOutboxRow[]): Map<string, string> => {
  const map = new Map<string, string>()
  for (const row of rows) {
    if (row.status !== 'pending' && row.status !== 'failed') continue
    // Un renacimiento deducido nace en el pull (no por una escritura del usuario)
    // pero es trabajo pendiente real: dispara el debounce para que la cola se
    // vacíe en el siguiente ciclo acotado y no espere al periódico de 10 min.
    const key = `${row.tableName}\u0000${row.recordKey}`
    // Horas canónicas en la firma: la misma hora con otra escritura no es un cambio.
    const updated = normalizeSyncTimestamp(row.clientUpdatedAt)
    const deleted = row.deletedAt ? normalizeSyncTimestamp(row.deletedAt) : ''
    map.set(key, [row.version ?? 0, updated, row.op, deleted, row.bootstrap ? 1 : 0].join('|'))
  }
  return map
}

const isUserOutboxChange = (
  previous: Map<string, string>,
  next: Map<string, string>,
): boolean => {
  for (const [key, signature] of next) {
    if (previous.get(key) !== signature) return true
  }
  return false
}

// F150 U7 (S10): una entrada bootstrap nueva o marcada es la primera subida de la
// cuenta: dispara ya (no espera el mínimo automático de 5 min ni el debounce).
const isBootstrapOutboxChange = (
  previous: Map<string, string>,
  next: Map<string, string>,
  rows: SyncOutboxRow[],
): boolean => {
  for (const row of rows) {
    if (!row.bootstrap) continue
    if (row.status !== 'pending' && row.status !== 'failed') continue
    const key = `${row.tableName}\u0000${row.recordKey}`
    if (previous.get(key) !== next.get(key)) return true
  }
  return false
}

export const createSyncScheduler = (deps: SyncSchedulerDeps): SyncScheduler => {
  const { db } = deps
  const tabId = deps.tabId ?? currentSyncTabId()
  const accountsEnabled = deps.accountsEnabled ?? accountsUiEnabled
  const isOnline = deps.isOnline ?? defaultOnline
  const isVisible = deps.isVisible ?? defaultVisible
  const now = deps.now ?? (() => new Date())
  const setTimer =
    deps.setTimer ??
    ((fn: () => void, ms: number) => globalThis.setTimeout(fn, ms) as unknown)
  const clearTimerFn =
    deps.clearTimer ??
    ((id: unknown) => {
      globalThis.clearTimeout(id as ReturnType<typeof globalThis.setTimeout>)
    })
  const watchOutbox =
    deps.watchOutbox ?? ((onRows: (rows: SyncOutboxRow[]) => void) => watchOutboxLive(db, onRows))

  let started = false
  let seeded = false
  let generation = 0
  let running = false
  let schedule: SyncScheduleState = initialSyncSchedule(null)
  let timerId: unknown = null
  let queuedTrigger: SyncScheduleTrigger | null = null
  let retryAtRef: number | null = null
  let previousSignatures: Map<string, string> | null = null
  let activeWorkoutRef = deps.isActiveWorkout ? deps.isActiveWorkout() : false
  let sessionValidRef = deps.isSessionValid ? deps.isSessionValid() : true
  let accountId: string | null = null
  let teardown: Array<() => void> = []

  const nowMs = (): number => {
    const ms = now().getTime()
    return Number.isFinite(ms) ? Math.floor(ms) : Date.now()
  }

  const bridge: SyncController = {
    running: false,
    manualDeferred: false,
    syncNow: () => syncNow(),
    retryFailed: () => {
      void retryFailed()
    },
  }

  const updateBridge = (): void => {
    const manualDeferred = schedule.manualPending && activeWorkoutRef && !running
    bridge.running = running
    bridge.manualDeferred = manualDeferred
    updateSyncController({ running, manualDeferred })
  }

  const env = () => ({
    nowMs: nowMs(),
    visible: isVisible(),
    online: isOnline(),
    sessionValid: sessionValidRef,
    activeWorkout: activeWorkoutRef,
    running,
    retryAtMs: retryAtRef,
  })

  const clearTimer = (): void => {
    if (timerId !== null) {
      clearTimerFn(timerId)
      timerId = null
    }
  }

  const arm = (nextWakeAtMs: number | null): void => {
    clearTimer()
    if (!started || nextWakeAtMs === null) return
    const delay = Math.max(0, nextWakeAtMs - nowMs())
    timerId = setTimer(() => {
      timerId = null
      handleTimer()
    }, delay)
  }

  const applyDecision = (decision: SyncScheduleDecision): void => {
    if (!started) return
    schedule = decision.state
    updateBridge()
    if (decision.run && !running) {
      void runCycle(decision.run)
      return
    }
    arm(decision.nextWakeAtMs)
  }

  const handleTimer = (): void => {
    if (!started || !seeded) return
    applyDecision(scheduleSyncTimer(schedule, env()))
  }

  const handleTrigger = (trigger: SyncScheduleTrigger): void => {
    if (!started) return
    if (!seeded) {
      queuedTrigger = queuedTrigger === 'manual' || trigger === 'manual' ? 'manual' : trigger
      return
    }
    applyDecision(scheduleSyncTrigger(schedule, env(), trigger))
  }

  const reEvaluate = (): void => {
    if (!started || !seeded) return
    applyDecision(scheduleCycleFinished(schedule, env()))
  }

  // F150 U7 (S11): primera descarga pendiente = espera abierta o base de cuenta que
  // nunca sincronizó (sin lastSyncAt, sin bootstrap y sin cursores). Con sesión y en
  // línea el primer ciclo corre ya, igual que la primera subida.
  const hasFirstPullPending = async (): Promise<boolean> => {
    try {
      const hold = await readInitialPullHold(db)
      if (hold?.pending) return true
      const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
      const b = state?.bootstrap
      const bootstrapped =
        Boolean(b) && b !== false && b !== null && b !== 0 && b !== 'false' && b !== 'pending'
      if (state?.lastSyncAt || bootstrapped) return false
      return (await db.table('syncCursors').count()) === 0
    } catch {
      return false
    }
  }

  const hasFreshPending = async (): Promise<boolean> => {
    try {
      const rows = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
      const nowIso = new Date(nowMs()).toISOString()
      return rows.some(
        (row) =>
          row.status === 'pending' &&
          (row.nextAttemptAt === undefined ||
            compareSyncTimestamps(row.nextAttemptAt, nowIso) <= 0),
      )
    } catch {
      return false
    }
  }

  // El lease de un ciclo que murió con la app/pestaña (60 s) bloquea el lock
  // compartido: se despierta el único temporizador al vencer para reintentar solo.
  const readLockWakeAt = async (): Promise<number> => {
    try {
      const lock = (await db.table('syncState').get('lock')) as SyncStateRow | undefined
      const expiry = lock?.lockExpiresAt ? Date.parse(lock.lockExpiresAt) : Number.NaN
      if (Number.isFinite(expiry)) return Math.max(nowMs(), expiry) + 100
    } catch {
      // sin lectura del lock: reintento corto
    }
    return nowMs() + 1_000
  }

  const readRetryAt = async (): Promise<number | null> => {
    try {
      const rows = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
      return earliestRetryAtMs(rows)
    } catch {
      return retryAtRef
    }
  }

  // Manual corre siempre: un backoff pendiente (p. ej. tras un 503) no puede
  // impedir que «Sincronizar ahora»/«Reintentar» intente la subida en el momento.
  const makePendingDue = async (): Promise<void> => {
    try {
      const table = db.table('syncOutbox')
      await db.transaction('rw', table, async () => {
        const rows = (await table.toArray()) as SyncOutboxRow[]
        for (const row of rows) {
          if (row.status !== 'pending' || row.nextAttemptAt === undefined) continue
          const next: SyncOutboxRow = { ...row }
          delete next.nextAttemptAt
          await table.put(next)
        }
      })
    } catch {
      // Si no se puede escribir la cola, el ciclo normal decidirá con lo que haya.
    }
  }

  // Un ciclo que no llega a correr (lock de otra pestaña o lease vencido de una app
  // muerta, o guardia diferida) no puede descartar los pedidos que llegaron mientras
  // estaba en curso: se fusionan con el estado previo para que el disparo al vencer
  // el lease los ejecute en vez de quedarse sin nada pendiente y apagar el único
  // temporizador (p. ej. reanudar la primera subida justo tras reabrir la app).
  const carryOver = (base: SyncScheduleState): SyncScheduleState => {
    const minOf = (a: number | null, b: number | null): number | null =>
      a === null ? b : b === null ? a : Math.min(a, b)
    const queued = schedule
    return {
      ...base,
      pendingAtMs: minOf(base.pendingAtMs, queued.pendingAtMs),
      debounceAtMs: minOf(base.debounceAtMs, queued.debounceAtMs),
      manualPending: base.manualPending || queued.manualPending,
    }
  }

  const runCycle = async (kind: 'auto' | 'manual'): Promise<void> => {
    if (running || !started || !accountId) return
    const gen = generation
    const previous =
      kind === 'manual' ? { ...schedule, manualPending: true } : schedule
    const startedAtMs = nowMs()
    running = true
    clearTimer()
    updateBridge()
    schedule = scheduleCycleStarted(schedule, startedAtMs)
    if (kind === 'manual') await makePendingDue()
    if (gen !== generation || !started) return
    let result: SyncCycleResult | null = null
    try {
      result = await runSyncCycle({
        db,
        accountId,
        getSession: deps.getSession,
        isSessionValid: () => sessionValidRef,
        isActiveWorkout: () => activeWorkoutRef,
        accountsEnabled,
        ...(deps.now ? { now: deps.now } : {}),
        tabId,
        ...(deps.pushTransport ? { pushTransport: deps.pushTransport } : {}),
        ...(deps.pullTransport ? { pullTransport: deps.pullTransport } : {}),
      })
    } catch {
      result = null
    }
    if (gen !== generation || !started) return
    // Lock tomado por otra pestaña o por un lease vencido de una app muerta: no
    // se consume lo pendiente (ni el pedido manual ni el mínimo): se restaura el
    // estado previo y se despierta al vencer el lease. El estado visible queda sin
    // «Sincronizando…» colgado (running=false) y con los cambios pendientes a la vista.
    if (result && result.push.status === 'in_progress') {
      const carried = carryOver(previous)
      const queuedPending = carried.pendingAtMs
      schedule = {
        ...carried,
        // El ciclo no llegó a ejecutarse: no consume el mínimo ni el trabajo pendiente.
        lastCycleAtMs: previous.lastCycleAtMs,
        pendingAtMs:
          queuedPending === null ? startedAtMs : Math.min(queuedPending, startedAtMs),
      }
      retryAtRef = await readRetryAt()
      if (gen !== generation || !started) return
      running = false
      updateBridge()
      arm(await readLockWakeAt())
      return
    }
    const deferredReason =
      result && result.push.status === 'deferred' ? result.push.reason : undefined
    if (deferredReason) {
      // Un ciclo aplazado por una guardia no consumió la cola ni movió el throttle.
      schedule = carryOver(previous)
      retryAtRef = await readRetryAt()
      if (gen !== generation || !started) return
      running = false
      // Se restaura lo pendiente sin consumirlo; `running: true` al evaluar evita
      // volver a correr en el acto (nada de bucles contra la misma guardia).
      const restored = scheduleCycleDeferred(schedule, {
        ...env(),
        nowMs: nowMs(),
        running: true,
      })
      schedule = restored.state
      updateBridge()
      if (deferredReason === 'legacy_link') {
        // La fase del vínculo cambió mientras el ciclo estaba en curso: se reevalúa
        // en el acto (la primera subida corre ya al llegar a `uploading`). Si sigue
        // antes del punto sin retorno, el despertador de siempre la reintenta.
        let stillBefore = true
        try {
          stillBefore = isBeforePointOfNoReturn(await readLegacyLinkJournal(accountId))
        } catch {
          stillBefore = false
        }
        if (gen !== generation || !started) return
        if (!stillBefore) {
          applyDecision(scheduleSyncTrigger(schedule, { ...env(), running: false }, 'link_finished'))
          return
        }
        arm(nowMs() + SYNC_DEFERRED_RETRY_MS)
        return
      }
      if (
        deferredReason === 'restore_in_progress' ||
        deferredReason === 'reset_in_progress' ||
        deferredReason === 'lock_lost'
      ) {
        // Aplazamiento transitorio: se reintenta en unos segundos.
        arm(nowMs() + SYNC_DEFERRED_RETRY_MS)
        return
      }
      // Otra guardia (entreno activo, sesión vencida, solo lectura, pestaña con el
      // lock): nada de bucles; se despierta con el próximo evento que corresponda.
      arm(null)
      return
    }
    retryAtRef = await readRetryAt()
    if (gen !== generation || !started) return
    running = false
    applyDecision(scheduleCycleFinished(schedule, env()))
  }

  const syncNow = (): void => {
    if (!started) return
    handleTrigger('manual')
  }

  const retryFailed = async (): Promise<void> => {
    if (!started) return
    try {
      await requeueFailedSyncRows(db, now())
    } catch {
      return
    }
    if (!started) return
    syncNow()
  }

  const onOutboxRows = (rows: SyncOutboxRow[]): void => {
    if (!started) return
    retryAtRef = earliestRetryAtMs(rows)
    const next = userSignatures(rows)
    const previous = previousSignatures
    previousSignatures = next
    if (previous === null) {
      if (seeded) reEvaluate()
      return
    }
    if (isUserOutboxChange(previous, next)) {
      handleTrigger(isBootstrapOutboxChange(previous, next, rows) ? 'link_finished' : 'write')
    } else reEvaluate()
  }

  // F150 U7 L6: una primera descarga que no puede empezar (sin conexión o sesión
  // inválida) no puede dejar la espera de logros/onboarding colgada hasta el tope.
  const releaseHoldIfBlocked = (reason: string): void => {
    if (isOnline() && sessionValidRef) return
    void releaseInitialPullHold(db, reason, now().toISOString()).catch(() => undefined)
  }

  const attachListeners = (): void => {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onOnline = (): void => handleTrigger('reconnect')
      const onOffline = (): void => {
        releaseHoldIfBlocked('offline')
        reEvaluate()
      }
      window.addEventListener('online', onOnline)
      window.addEventListener('offline', onOffline)
      teardown.push(() => {
        window.removeEventListener('online', onOnline)
        window.removeEventListener('offline', onOffline)
      })
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      const onVisibility = (): void => {
        if (isVisible()) handleTrigger('foreground')
        else reEvaluate()
      }
      document.addEventListener('visibilitychange', onVisibility)
      teardown.push(() => document.removeEventListener('visibilitychange', onVisibility))
    }
    if (isNative()) {
      let listener: Promise<{ remove: () => Promise<void> | void } | null> | null = null
      try {
        listener = onAppStateChange(({ isActive }) => {
          if (!started) return
          if (isActive) handleTrigger('foreground')
          else reEvaluate()
        }).catch(() => null)
      } catch {
        listener = null
      }
      teardown.push(() => {
        if (listener) void listener.then((handle) => handle?.remove()).catch(() => undefined)
      })
    }
    const unsubscribe = watchOutbox(onOutboxRows)
    teardown.push(unsubscribe)
  }

  const detachListeners = (): void => {
    for (const cleanup of teardown.splice(0)) {
      try {
        cleanup()
      } catch {
        // Limpieza best-effort: nunca debe impedir el desmontaje.
      }
    }
  }

  const stop = (): void => {
    if (!started) return
    started = false
    seeded = false
    generation += 1
    running = false
    clearTimer()
    detachListeners()
    previousSignatures = null
    queuedTrigger = null
    clearSyncController(bridge)
  }

  const start = (): void => {
    if (started) return
    if (!accountsEnabled()) return
    if (!isAccountDbName(db.name)) return
    const id = accountIdFromDbName(db.name)
    if (!id) return
    accountId = id
    if (deps.isSessionValid) {
      sessionValidRef = deps.isSessionValid()
    } else {
      try {
        sessionValidRef = currentSessionValidity(id).state !== 'expired'
      } catch {
        sessionValidRef = true
      }
    }
    started = true
    seeded = false
    generation += 1
    const gen = generation
    previousSignatures = null
    retryAtRef = null
    schedule = initialSyncSchedule(null)
    attachListeners()
    void (async () => {
      let lastCycleAtMs: number | null = null
      try {
        const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
        lastCycleAtMs = lastSyncAtMsOf(state)
      } catch {
        lastCycleAtMs = null
      }
      if (!started || gen !== generation) return
      schedule = initialSyncSchedule(lastCycleAtMs)
      seeded = true
      // El controlador se registra ya sembrado: un `requestSyncNow` que llega durante
      // el arranque no lo consume una instancia que se desmonta sin haber sembrado
      // (StrictMode / remontaje); queda pendiente en el puente y llega acá a tiempo.
      setSyncController(bridge)
      if (!started || gen !== generation) return
      releaseHoldIfBlocked('offline')
      if (running) return
      const trigger = queuedTrigger
      queuedTrigger = null
      if (trigger) {
        handleTrigger(trigger)
        return
      }
      let linkUploading = false
      try {
        const journal = await readLegacyLinkJournal(accountId)
        linkUploading = journal?.phase === 'uploading'
      } catch {
        linkUploading = false
      }
      let firstPullPending = false
      try {
        firstPullPending = await hasFirstPullPending()
      } catch {
        firstPullPending = false
      }
      if (!started || gen !== generation) return
      if (linkUploading || (firstPullPending && isOnline() && sessionValidRef)) {
        // La app arranca con la primera subida decidida o con una primera descarga
        // pendiente: corre ya, sin esperar el mínimo automático de 5 min.
        handleTrigger('link_finished')
      } else if (await hasFreshPending()) {
        if (!started || gen !== generation) return
        // Cambios escritos antes de recargar/volver a entrar: se programan ya y el
        // mínimo de 5 min los corre en el borde (no se espera el periódico de 10 min).
        handleTrigger('reconnect')
      } else {
        handleTrigger('foreground')
      }
    })()
  }

  const setActiveWorkout = (active: boolean): void => {
    if (active === activeWorkoutRef) return
    activeWorkoutRef = active
    if (!started || !seeded) return
    if (active) reEvaluate()
    else handleTrigger('workout_finished')
  }

  const setSessionValid = (valid: boolean): void => {
    if (valid === sessionValidRef) return
    sessionValidRef = valid
    if (!started || !seeded) return
    if (valid) handleTrigger('session_resumed')
    else {
      releaseHoldIfBlocked('session_invalid')
      reEvaluate()
    }
  }

  return {
    start,
    stop,
    setActiveWorkout,
    setSessionValid,
    syncNow,
    retryFailed,
    isRunning: () => running,
  }
}
