// F150 U6 (S1–S4, diseño §4.6): decisión pura de cuándo sincronizar. No usa
// temporizadores ni relojes propios: recibe el estado, las condiciones y la hora, y
// devuelve si hay que correr un ciclo (automático o manual) y cuándo despertar el
// único temporizador. El runner de data/sync solo ejecuta esta decisión.

// Mínimo entre ciclos automáticos: lo que llegue antes se fusiona y no se pierde.
export const SYNC_MIN_AUTO_GAP_MS = 5 * 60_000
// Debounce de escrituras: una ráfaga de cambios produce un solo ciclo.
export const SYNC_WRITE_DEBOUNCE_MS = 5_000
// Ciclo periódico mientras la app está visible.
export const SYNC_PERIODIC_MS = 10 * 60_000
// Tras un aplazamiento transitorio (restauración o reset en curso) se reintenta.
export const SYNC_DEFERRED_RETRY_MS = 5_000

export type SyncScheduleTrigger =
  | 'reconnect'
  | 'foreground'
  | 'write'
  | 'periodic'
  | 'retry'
  | 'workout_finished'
  | 'session_resumed'
  | 'link_finished'
  | 'manual'

export interface SyncScheduleState {
  // Inicio del último ciclo ejecutado (automático o manual). null = nunca hubo ciclo.
  lastCycleAtMs: number | null
  // Trabajo automático fusionado esperando el mínimo de 5 min o una condición.
  pendingAtMs: number | null
  // Fin del debounce de escrituras pendiente (una ráfaga = un ciclo).
  debounceAtMs: number | null
  // Pedido manual aplazado (entreno activo o ciclo en curso).
  manualPending: boolean
}

export interface SyncScheduleConditions {
  nowMs: number
  visible: boolean
  online: boolean
  sessionValid: boolean
  activeWorkout: boolean
  running: boolean
  // Primer nextAttemptAt de la outbox (reintentos del motor), si existe.
  retryAtMs?: number | null
}

export interface SyncScheduleDecision {
  state: SyncScheduleState
  run: 'auto' | 'manual' | null
  nextWakeAtMs: number | null
  // Hay un pedido manual esperando a que termine el entreno en curso.
  manualDeferred: boolean
}

export const initialSyncSchedule = (lastCycleAtMs: number | null = null): SyncScheduleState => ({
  lastCycleAtMs,
  pendingAtMs: null,
  debounceAtMs: null,
  manualPending: false,
})

// Un reloj que retrocede no puede trabar el throttle ni el periódico: si el último
// ciclo quedó «en el futuro», se toma la hora actual como referencia.
const normalizeLastCycle = (lastCycleAtMs: number | null, nowMs: number): number | null => {
  if (lastCycleAtMs === null || !Number.isFinite(lastCycleAtMs)) return null
  return lastCycleAtMs > nowMs ? nowMs : lastCycleAtMs
}

const minTime = (current: number | null, candidate: number): number =>
  current === null ? candidate : Math.min(current, candidate)

const autoAllowed = (cond: SyncScheduleConditions): boolean =>
  cond.sessionValid && cond.visible && cond.online && !cond.activeWorkout && !cond.running

const autoAllowedAtMs = (lastCycleAtMs: number | null): number =>
  lastCycleAtMs === null ? Number.NEGATIVE_INFINITY : lastCycleAtMs + SYNC_MIN_AUTO_GAP_MS

const isRetryDue = (
  retryAtMs: number | null | undefined,
  lastCycleAtMs: number | null,
): retryAtMs is number =>
  typeof retryAtMs === 'number' &&
  Number.isFinite(retryAtMs) &&
  // Un nextAttemptAt anterior al último ciclo quedó viejo (p. ej. tras needs_reauth)
  // y no debe despertar bucles inmediatos.
  (lastCycleAtMs === null || retryAtMs > lastCycleAtMs)

const evaluate = (
  input: SyncScheduleState,
  cond: SyncScheduleConditions,
): SyncScheduleDecision => {
  const lastCycleAtMs = normalizeLastCycle(input.lastCycleAtMs, cond.nowMs)
  let state: SyncScheduleState = { ...input, lastCycleAtMs }

  // El debounce vencido se convierte en trabajo automático fusionado.
  if (state.debounceAtMs !== null && state.debounceAtMs <= cond.nowMs) {
    state = {
      ...state,
      pendingAtMs: minTime(state.pendingAtMs, state.debounceAtMs),
      debounceAtMs: null,
    }
  }

  // Sin sesión válida no corre nada (ni manual): la cola espera a revalidar.
  if (!cond.sessionValid) {
    return {
      state: { ...state, manualPending: false },
      run: null,
      nextWakeAtMs: null,
      manualDeferred: false,
    }
  }

  const manualDeferred = state.manualPending && cond.activeWorkout && !cond.running

  // Manual corre siempre, salvo entreno activo (se difiere) o ciclo en curso.
  if (state.manualPending && !cond.activeWorkout && !cond.running) {
    return {
      state: { ...state, manualPending: false, pendingAtMs: null, debounceAtMs: null },
      run: 'manual',
      nextWakeAtMs: null,
      manualDeferred: false,
    }
  }

  // Automático: solo con la app visible, en línea, sesión válida, sin entreno y
  // respetando el mínimo de 5 min desde el último ciclo.
  if (
    autoAllowed(cond) &&
    state.pendingAtMs !== null &&
    cond.nowMs >= autoAllowedAtMs(lastCycleAtMs)
  ) {
    return {
      state: { ...state, pendingAtMs: null, debounceAtMs: null, manualPending: false },
      run: 'auto',
      nextWakeAtMs: null,
      manualDeferred: false,
    }
  }

  let nextWakeAtMs: number | null = null
  if (autoAllowed(cond)) {
    const floor = Math.max(cond.nowMs, autoAllowedAtMs(lastCycleAtMs))
    const candidates: number[] = []
    if (state.pendingAtMs !== null) candidates.push(Math.max(state.pendingAtMs, floor))
    if (state.debounceAtMs !== null) candidates.push(Math.max(state.debounceAtMs, floor))
    if (isRetryDue(cond.retryAtMs, lastCycleAtMs)) {
      candidates.push(Math.max(cond.retryAtMs, floor))
    }
    if (lastCycleAtMs !== null) {
      candidates.push(Math.max(lastCycleAtMs + SYNC_PERIODIC_MS, floor))
    }
    if (candidates.length > 0) nextWakeAtMs = Math.min(...candidates)
  }

  return { state, run: null, nextWakeAtMs, manualDeferred }
}

export const scheduleSyncTrigger = (
  state: SyncScheduleState,
  cond: SyncScheduleConditions,
  trigger: SyncScheduleTrigger,
): SyncScheduleDecision => {
  if (!cond.sessionValid) return evaluate({ ...state, manualPending: false }, cond)
  switch (trigger) {
    case 'manual':
    case 'link_finished':
      // La primera subida (journal en `uploading`) corre ya, igual que un manual:
      // no espera el mínimo de 5 min de los ciclos automáticos.
      return evaluate({ ...state, manualPending: true }, cond)
    case 'write':
      // Debounce con arrastre: cada escritura de la ráfaga reinicia el plazo.
      return evaluate(
        { ...state, debounceAtMs: cond.nowMs + SYNC_WRITE_DEBOUNCE_MS },
        cond,
      )
    case 'foreground':
    case 'session_resumed': {
      // Al volver a primer plano solo hay ciclo si pasaron ≥ 5 min del último.
      const lastCycleAtMs = normalizeLastCycle(state.lastCycleAtMs, cond.nowMs)
      const due =
        lastCycleAtMs === null || cond.nowMs - lastCycleAtMs >= SYNC_MIN_AUTO_GAP_MS
      if (!due) return evaluate(state, cond)
      return evaluate({ ...state, pendingAtMs: minTime(state.pendingAtMs, cond.nowMs) }, cond)
    }
    case 'reconnect':
    case 'periodic':
    case 'retry':
      return evaluate({ ...state, pendingAtMs: minTime(state.pendingAtMs, cond.nowMs) }, cond)
    case 'workout_finished':
      // El trabajo ya quedó en cola (pending/manual): solo cambian las condiciones.
      return evaluate(state, cond)
  }
}

// Disparo del único temporizador: promueve lo que venció (debounce, reintento del
// motor, periódico) y decide.
export const scheduleSyncTimer = (
  state: SyncScheduleState,
  cond: SyncScheduleConditions,
): SyncScheduleDecision => {
  const lastCycleAtMs = normalizeLastCycle(state.lastCycleAtMs, cond.nowMs)
  let next = { ...state, lastCycleAtMs }
  if (next.debounceAtMs !== null && next.debounceAtMs <= cond.nowMs) {
    next = {
      ...next,
      pendingAtMs: minTime(next.pendingAtMs, next.debounceAtMs),
      debounceAtMs: null,
    }
  }
  if (isRetryDue(cond.retryAtMs, lastCycleAtMs) && cond.retryAtMs <= cond.nowMs) {
    next = { ...next, pendingAtMs: minTime(next.pendingAtMs, cond.nowMs) }
  }
  if (lastCycleAtMs !== null && cond.nowMs >= lastCycleAtMs + SYNC_PERIODIC_MS) {
    next = { ...next, pendingAtMs: minTime(next.pendingAtMs, cond.nowMs) }
  }
  return evaluate(next, cond)
}

// Arranca un ciclo: el último ciclo pasa a ser ahora y lo fusionado se consume.
export const scheduleCycleStarted = (
  _state: SyncScheduleState,
  nowMs: number,
): SyncScheduleState => ({
  lastCycleAtMs: nowMs,
  pendingAtMs: null,
  debounceAtMs: null,
  manualPending: false,
})

// Un ciclo aplazado no consume lo que estaba en cola: se restaura tal cual y se
// reintenta cuando la condición lo permita.
export const scheduleCycleDeferred = (
  previous: SyncScheduleState,
  cond: SyncScheduleConditions,
): SyncScheduleDecision =>
  evaluate(
    {
      ...previous,
      pendingAtMs: minTime(previous.pendingAtMs, cond.nowMs),
    },
    cond,
  )

export const scheduleCycleFinished = (
  state: SyncScheduleState,
  cond: SyncScheduleConditions,
): SyncScheduleDecision => evaluate(state, cond)
