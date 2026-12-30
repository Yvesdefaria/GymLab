// Propósito: Decisión pura de disparadores de sync (S1–S4): mínimo de 5 min entre automáticos con fusión sin pérdida, debounce de 5 s por ráfaga, foreground condicional, periódico de 10 min, reintentos nextAttemptAt con un solo despertar, manual siempre, entreno activo que aplaza y corre al terminar, sesión inválida que no corre, reloj que retrocede.
// Cubre: F150 U6 (S1–S4, diseño §4.5–§4.6) · Ejecutar: npx vitest run tests/unit/domain/sincronizacion/syncSchedule.test.ts
import { describe, expect, it } from 'vitest'
import {
  SYNC_MIN_AUTO_GAP_MS,
  SYNC_PERIODIC_MS,
  SYNC_WRITE_DEBOUNCE_MS,
  initialSyncSchedule,
  scheduleCycleDeferred,
  scheduleCycleFinished,
  scheduleCycleStarted,
  scheduleSyncTimer,
  scheduleSyncTrigger,
  type SyncScheduleConditions,
  type SyncScheduleState,
} from '@/domain/syncSchedule'

const T = 1_000_000_000_000

const cond = (over: Partial<SyncScheduleConditions> = {}): SyncScheduleConditions => ({
  nowMs: T,
  visible: true,
  online: true,
  sessionValid: true,
  activeWorkout: false,
  running: false,
  retryAtMs: null,
  ...over,
})

const started = (lastCycleAtMs = T): SyncScheduleState => ({
  lastCycleAtMs,
  pendingAtMs: null,
  debounceAtMs: null,
  manualPending: false,
})

describe('S1 · mínimo de 5 min, fusión sin pérdida y debounce', () => {
  it('sin ciclo previo, reconectar corre de inmediato; con uno reciente, lo fusiona y despierta a los 5 min', () => {
    const first = scheduleSyncTrigger(initialSyncSchedule(null), cond(), 'reconnect')
    expect(first.run).toBe('auto')
    expect(first.nextWakeAtMs).toBeNull()

    const early = scheduleSyncTrigger(started(T), cond({ nowMs: T + 60_000 }), 'reconnect')
    expect(early.run).toBeNull()
    expect(early.state.pendingAtMs).toBe(T + 60_000)
    expect(early.nextWakeAtMs).toBe(T + SYNC_MIN_AUTO_GAP_MS)

    // Otro disparo temprano se junta con el pendiente (no se pierde ni adelanta).
    const alsoEarly = scheduleSyncTrigger(
      early.state,
      cond({ nowMs: T + 120_000 }),
      'periodic',
    )
    expect(alsoEarly.state.pendingAtMs).toBe(T + 60_000)
    expect(alsoEarly.nextWakeAtMs).toBe(T + SYNC_MIN_AUTO_GAP_MS)

    const due = scheduleSyncTimer(
      alsoEarly.state,
      cond({ nowMs: T + SYNC_MIN_AUTO_GAP_MS }),
    )
    expect(due.run).toBe('auto')
    expect(due.state.pendingAtMs).toBeNull()
  })

  it('una ráfaga de escrituras reinicia el debounce de 5 s y produce un solo ciclo', () => {
    const first = scheduleSyncTrigger(initialSyncSchedule(null), cond({ nowMs: T }), 'write')
    expect(first.run).toBeNull()
    expect(first.nextWakeAtMs).toBe(T + SYNC_WRITE_DEBOUNCE_MS)
    const second = scheduleSyncTrigger(
      first.state,
      cond({ nowMs: T + 2_000 }),
      'write',
    )
    expect(second.state.debounceAtMs).toBe(T + 2_000 + SYNC_WRITE_DEBOUNCE_MS)
    expect(second.nextWakeAtMs).toBe(T + 2_000 + SYNC_WRITE_DEBOUNCE_MS)
    // Antes del debounce no corre nada.
    const before = scheduleSyncTimer(second.state, cond({ nowMs: T + 6_999 }))
    expect(before.run).toBeNull()
    const due = scheduleSyncTimer(second.state, cond({ nowMs: T + 7_000 }))
    expect(due.run).toBe('auto')
  })

  it('lo que llega dentro de los 5 min no pierde el ciclo: espera el límite y corre', () => {
    const first = scheduleSyncTrigger(started(T), cond({ nowMs: T + 240_000 }), 'write')
    // Debounce vence a los 5 s, pero el mínimo de 5 min manda.
    expect(first.nextWakeAtMs).toBe(T + SYNC_MIN_AUTO_GAP_MS)
    const atDebounce = scheduleSyncTimer(first.state, cond({ nowMs: T + 245_000 }))
    expect(atDebounce.run).toBeNull()
    expect(atDebounce.state.pendingAtMs).toBe(T + 245_000)
    expect(atDebounce.nextWakeAtMs).toBe(T + SYNC_MIN_AUTO_GAP_MS)
    const atFloor = scheduleSyncTimer(atDebounce.state, cond({ nowMs: T + SYNC_MIN_AUTO_GAP_MS }))
    expect(atFloor.run).toBe('auto')
  })

  it('primer plano solo dispara si pasaron ≥ 5 min del último ciclo', () => {
    const tooSoon = scheduleSyncTrigger(started(T), cond({ nowMs: T + 299_999 }), 'foreground')
    expect(tooSoon.run).toBeNull()
    expect(tooSoon.state.pendingAtMs).toBeNull()
    expect(tooSoon.nextWakeAtMs).toBe(T + SYNC_PERIODIC_MS)
    const due = scheduleSyncTrigger(started(T), cond({ nowMs: T + 300_000 }), 'foreground')
    expect(due.run).toBe('auto')
    const never = scheduleSyncTrigger(initialSyncSchedule(null), cond(), 'foreground')
    expect(never.run).toBe('auto')
  })

  it('periódico cada 10 min mientras está visible', () => {
    const idle = scheduleCycleFinished(started(T), cond({ nowMs: T + 60_000 }))
    expect(idle.run).toBeNull()
    expect(idle.nextWakeAtMs).toBe(T + SYNC_PERIODIC_MS)
    const fired = scheduleSyncTimer(started(T), cond({ nowMs: T + SYNC_PERIODIC_MS }))
    expect(fired.run).toBe('auto')
    // Oculto no programa nada; en línea apagada tampoco.
    expect(scheduleCycleFinished(started(T), cond({ visible: false })).nextWakeAtMs).toBeNull()
    expect(scheduleCycleFinished(started(T), cond({ online: false })).nextWakeAtMs).toBeNull()
  })

  it('manual corre siempre, aunque el último ciclo haya sido hace un segundo', () => {
    const manual = scheduleSyncTrigger(started(T), cond({ nowMs: T + 1_000 }), 'manual')
    expect(manual.run).toBe('manual')
    expect(manual.state.manualPending).toBe(false)
  })

  it('los reintentos del motor (nextAttemptAt) despiertan un ciclo en su hora', () => {
    const waiting = scheduleCycleFinished(
      initialSyncSchedule(null),
      cond({ nowMs: T, retryAtMs: T + 30_000 }),
    )
    expect(waiting.run).toBeNull()
    expect(waiting.nextWakeAtMs).toBe(T + 30_000)
    const before = scheduleSyncTimer(waiting.state, cond({ nowMs: T + 29_999, retryAtMs: T + 30_000 }))
    expect(before.run).toBeNull()
    const due = scheduleSyncTimer(waiting.state, cond({ nowMs: T + 30_000, retryAtMs: T + 30_000 }))
    expect(due.run).toBe('auto')
  })

  it('un nextAttemptAt anterior al último ciclo no despierta en bucle (p. ej. tras needs_reauth)', () => {
    const decision = scheduleCycleFinished(
      started(T),
      cond({ nowMs: T + 1_000, retryAtMs: T - 5_000 }),
    )
    expect(decision.run).toBeNull()
    expect(decision.nextWakeAtMs).toBe(T + SYNC_PERIODIC_MS)
  })

  it('reloj que retrocede: el último ciclo futuro no traba el throttle ni el periódico', () => {
    const behind = started(T + 60 * 60_000)
    const early = scheduleSyncTrigger(behind, cond({ nowMs: T }), 'foreground')
    expect(early.run).toBeNull()
    const write = scheduleSyncTrigger(behind, cond({ nowMs: T }), 'write')
    // Se normaliza el último ciclo a «ahora»: el mínimo vence a los 5 min, no en 1 h.
    expect(write.nextWakeAtMs).toBe(T + SYNC_MIN_AUTO_GAP_MS)
    const due = scheduleSyncTimer(write.state, cond({ nowMs: T + SYNC_MIN_AUTO_GAP_MS }))
    expect(due.run).toBe('auto')
  })
})

describe('S2 · entreno activo aplaza todo y manual se difiere', () => {
  it('con entreno activo nada automático corre ni programa temporizador', () => {
    const workout = cond({ activeWorkout: true })
    const reconnect = scheduleSyncTrigger(initialSyncSchedule(null), workout, 'reconnect')
    expect(reconnect.run).toBeNull()
    expect(reconnect.state.pendingAtMs).toBe(T)
    expect(reconnect.nextWakeAtMs).toBeNull()
    const write = scheduleSyncTrigger(reconnect.state, { ...workout, nowMs: T + 1_000 }, 'write')
    expect(write.run).toBeNull()
    expect(write.nextWakeAtMs).toBeNull()
    const periodic = scheduleSyncTimer(started(T), { ...workout, nowMs: T + SYNC_PERIODIC_MS })
    expect(periodic.run).toBeNull()
    // Al terminar, el trabajo en cola corre.
    const finished = scheduleSyncTrigger(
      write.state,
      { ...workout, activeWorkout: false, nowMs: T + 60_000 },
      'workout_finished',
    )
    expect(finished.run).toBe('auto')
    expect(finished.state.pendingAtMs).toBeNull()
  })

  it('manual durante un entreno queda diferido y corre al terminar aunque el último ciclo sea reciente', () => {
    const manual = scheduleSyncTrigger(started(T), cond({ activeWorkout: true, nowMs: T + 10_000 }), 'manual')
    expect(manual.run).toBeNull()
    expect(manual.state.manualPending).toBe(true)
    expect(manual.manualDeferred).toBe(true)
    expect(manual.nextWakeAtMs).toBeNull()
    const finished = scheduleSyncTrigger(
      manual.state,
      cond({ activeWorkout: false, nowMs: T + 20_000 }),
      'workout_finished',
    )
    expect(finished.run).toBe('manual')
    expect(finished.manualDeferred).toBe(false)
    expect(finished.state.manualPending).toBe(false)
  })
})

describe('S3 · sesión vencida y ciclos aplazados', () => {
  it('sin sesión válida no corre nada, ni manual, y no programa despertar', () => {
    const invalid = cond({ sessionValid: false })
    for (const trigger of ['reconnect', 'foreground', 'write', 'periodic', 'retry', 'manual'] as const) {
      const decision = scheduleSyncTrigger(started(T - SYNC_MIN_AUTO_GAP_MS), invalid, trigger)
      expect(decision.run, trigger).toBeNull()
      expect(decision.nextWakeAtMs, trigger).toBeNull()
    }
    // Al volver la sesión, el trabajo guardado se retoma.
    const pending = scheduleSyncTrigger(initialSyncSchedule(null), cond({ online: false }), 'write')
    const waiting = scheduleSyncTimer(pending.state, cond({ nowMs: T + 5_000, online: false }))
    expect(waiting.state.pendingAtMs).toBe(T + 5_000)
    const resumed = scheduleSyncTrigger(
      waiting.state,
      cond({ nowMs: T + 6_000 }),
      'session_resumed',
    )
    expect(resumed.run).toBe('auto')
  })

  it('un ciclo aplazado restaura lo pendiente y no lo consume', () => {
    const previous = started(T - SYNC_MIN_AUTO_GAP_MS)
    const restored = scheduleCycleDeferred(previous, {
      ...cond({ nowMs: T }),
      running: true,
    })
    expect(restored.run).toBeNull()
    expect(restored.state.pendingAtMs).toBe(T)
    expect(restored.state.lastCycleAtMs).toBe(T - SYNC_MIN_AUTO_GAP_MS)
    const after = scheduleCycleFinished(restored.state, cond({ nowMs: T + 1_000 }))
    expect(after.run).toBe('auto')
  })
})

describe('S4 · trigger durante un ciclo en curso', () => {
  it('un disparo mientras corre no arranca otro ciclo; queda pendiente para después', () => {
    const runningState = scheduleCycleStarted(started(T - 10 * 60_000), T)
    const during = scheduleSyncTrigger(
      runningState,
      cond({ nowMs: T + 1_000, running: true }),
      'reconnect',
    )
    expect(during.run).toBeNull()
    expect(during.state.pendingAtMs).toBe(T + 1_000)
    expect(during.nextWakeAtMs).toBeNull()
    const manualDuring = scheduleSyncTrigger(
      during.state,
      cond({ nowMs: T + 2_000, running: true }),
      'manual',
    )
    expect(manualDuring.run).toBeNull()
    expect(manualDuring.state.manualPending).toBe(true)
    // Al terminar el ciclo, el manual pendiente corre de inmediato.
    const finished = scheduleCycleFinished(manualDuring.state, cond({ nowMs: T + 3_000 }))
    expect(finished.run).toBe('manual')
  })
})
