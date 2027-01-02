// @vitest-environment jsdom
/// <reference types="node" />
// Propósito: Programador de ciclos (S1–S4) con temporizadores falsos y base de cuenta real: ráfaga de 50 escrituras = un ciclo tras el debounce, disparo durante un ciclo en curso, sin conexión y reconexión, entreno activo a mitad de espera que corre al terminar, manual durante un entreno, dos pestañas con un solo ciclo, reloj que retrocede, cambio de cuenta con un ciclo en vuelo, reintento nextAttemptAt con un solo temporizador, restauración aplazada, liveQuery real de la outbox y listeners limpiados al parar.
// Cubre: F150 U6 (S1–S4, diseño §4.5–§4.6) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/scheduler.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import { SyncPushTransportError, type SyncOutboxRow, type SyncPushRow, type SyncStateRow } from '@/domain/sync'
import { createSyncScheduler, type SyncSchedulerDeps } from '@/data/sync/scheduler'
import { getSyncControllerSnapshot, requestSyncNow, setSyncController } from '@/data/sync/statusBus'
import { deleteLegacyLinkJournalDatabase, writeLegacyLinkJournal } from '@/data/legacyLink/journal'
import { enqueueAllSyncableRows } from '@/data/legacyLink/firstUpload'
import { computeSyncStatus } from '@/domain/syncStatus'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { beginRestoreActivity, endRestoreActivity } from '@/data/repositories/dexie/syncMarks'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  SESSION_A,
  nextUid,
  openAccount,
  transportFor,
} from '../../../helpers/sincronizacion/pullFixtures'
import { FakeSyncServer, createFakeSyncTransport } from '../../../helpers/sincronizacion/fakeSyncServer'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

const START = new Date('2026-12-30T12:00:00.000Z').getTime()
const MIN = 60_000

const flush = async (): Promise<void> => {
  // Cada request de fake-indexeddb se resuelve en un setImmediate distinto; un ciclo
  // completo encadena decenas de transacciones/consultas.
  for (let i = 0; i < 100; i += 1) {
    for (let j = 0; j < 4; j += 1) await Promise.resolve()
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}

const advance = async (ms: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms)
  await flush()
}

const addWorkout = (db: GymLabDB, id: number, over: Record<string, unknown> = {}) =>
  db.table('workouts').add({
    id,
    uid: nextUid(),
    startedAt: new Date(START).toISOString(),
    finishedAt: null,
    routineId: null,
    routineDayId: null,
    localDate: `2026-12-${String((id % 28) + 1).padStart(2, '0')}`,
    notes: `w${id}`,
    ...over,
  } as never)

let online = true
let visible = true

interface Harness {
  db: GymLabDB
  server: FakeSyncServer
  push: ReturnType<typeof createFakeSyncTransport>
  scheduler: ReturnType<typeof createSyncScheduler>
  activeWorkout: { value: boolean }
  sessionValid: { value: boolean }
  syncOutbox: () => Promise<void>
  boot: () => Promise<void>
  stop: () => void
  newScheduler: () => ReturnType<typeof createSyncScheduler>
}

const makeHarness = async (
  opts: {
    accountId?: string
    lastSyncOffsetMs?: number | null
    overrides?: Partial<SyncSchedulerDeps>
    beforeCall?: (call: { rows: SyncPushRow[]; index: number }) => Promise<void> | void
    accountDb?: GymLabDB
    liveWatch?: boolean
  } = {},
): Promise<Harness> => {
  const db = opts.accountDb ?? (await openAccount(opts.accountId ?? ACCOUNT_A))
  const session = { ...SESSION_A, userId: opts.accountId ?? ACCOUNT_A }
  const server = new FakeSyncServer({ now: () => new Date() })
  const push = createFakeSyncTransport(server, {
    beforeCall: async (call) => {
      await opts.beforeCall?.(call)
    },
  })
  if (opts.lastSyncOffsetMs !== undefined && opts.lastSyncOffsetMs !== null) {
    await db.table('syncState').put({
      key: 'state',
      lastSyncAt: new Date(Date.now() + opts.lastSyncOffsetMs).toISOString(),
    })
  }
  const basePull = transportFor(server, session.userId)
  let pullCalls = 0
  const pullTransport = {
    async pull(cursors: Record<string, number>, options: { limit: number }) {
      pullCalls += 1
      return basePull.pull(cursors, { userId: session.userId, limit: options.limit })
    },
  }
  const activeWorkout = { value: false }
  const sessionValid = { value: true }
  let emitter: ((rows: SyncOutboxRow[]) => void) | null = null
  const manualWatch = (cb: (rows: SyncOutboxRow[]) => void) => {
    emitter = cb
    return () => {
      if (emitter === cb) emitter = null
    }
  }
  const buildScheduler = () =>
    createSyncScheduler({
      db,
      getSession: async () => session,
      accountsEnabled: () => true,
      isOnline: () => online,
      isVisible: () => visible,
      isActiveWorkout: () => activeWorkout.value,
      isSessionValid: () => sessionValid.value,
      now: () => new Date(Date.now()),
      ...(opts.liveWatch ? {} : { watchOutbox: manualWatch }),
      pushTransport: push,
      pullTransport,
      ...opts.overrides,
    })
  const scheduler = buildScheduler()
  const syncOutbox = async (): Promise<void> => {
    if (!emitter) return
    emitter((await db.table('syncOutbox').toArray()) as SyncOutboxRow[])
    await flush()
  }
  const boot = async (): Promise<void> => {
    scheduler.start()
    await flush()
    // Línea base del liveQuery/suscripción con la cola tal cual está al arrancar.
    await syncOutbox()
  }
  return {
    db,
    server,
    push,
    scheduler,
    activeWorkout,
    sessionValid,
    syncOutbox,
    boot,
    stop: () => scheduler.stop(),
    newScheduler: buildScheduler,
  }
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
  online = true
  visible = true
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(START)
})

afterEach(async () => {
  setSyncController(null)
  vi.useRealTimers()
  setAccountsUiEnabledForTests(false)
  await deleteLegacyLinkJournalDatabase()
  await closeOpened()
})

describe('S1 · disparadores', () => {
  it('una ráfaga de 50 escrituras produce un solo ciclo 5 s después de la última', async () => {
    const h = await makeHarness({ lastSyncOffsetMs: -(5 * MIN - 3_000) })
    await h.boot()
    expect(h.push.calls).toHaveLength(0)

    for (let i = 1; i <= 50; i += 1) await addWorkout(h.db, i)
    await h.syncOutbox()
    expect(h.push.calls).toHaveLength(0)

    // El mínimo de 5 min venció a los 3 s, pero el debounce de 5 s manda: aún nada.
    await advance(4_990)
    expect(h.push.calls).toHaveLength(0)

    await advance(20)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows).toHaveLength(50)

    await advance(30_000)
    expect(h.push.calls).toHaveLength(1)
    h.stop()
  })

  it('el debounce reinicia con cada escritura de la ráfaga (una ráfaga = un ciclo)', async () => {
    const h = await makeHarness({ lastSyncOffsetMs: -(5 * MIN - 1_000) })
    await h.boot()
    await addWorkout(h.db, 1)
    await h.syncOutbox()
    await advance(3_000)
    await addWorkout(h.db, 2)
    await h.syncOutbox()
    await advance(4_900)
    expect(h.push.calls).toHaveLength(0)
    await advance(200)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows).toHaveLength(2)
    h.stop()
  })

  it('al arrancar con cambios pendientes los programa al borde del mínimo (no espera el periódico de 10 min)', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    const h = await makeHarness({ accountDb: db, lastSyncOffsetMs: -2 * MIN })
    await h.boot()
    expect(h.push.calls).toHaveLength(0)
    await advance(3 * MIN - 100)
    expect(h.push.calls).toHaveLength(0)
    await advance(200)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows.some((r) => r.table === 'workouts')).toBe(true)
    h.stop()
  })

  it('un renacimiento deducido (revival) en la outbox dispara el debounce y sale en el siguiente ciclo acotado', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    const outbox = db.table('syncOutbox')
    const [created] = (await outbox.toArray()) as SyncOutboxRow[]
    // La fila ya se había enviado (fuera de la firma de escritura del usuario) y el
    // pull crea el renacimiento deducido como trabajo pendiente interno.
    await outbox.put({ ...created!, status: 'sent' })
    const h = await makeHarness({ accountDb: db, lastSyncOffsetMs: -10 * MIN })
    await h.boot()
    await flush()
    expect(h.push.calls).toHaveLength(0)

    await outbox.put({ ...created!, status: 'pending', revival: true })
    await h.syncOutbox()
    // El debounce de 5 s se promueve, pero el mínimo de 5 min lo corre en el borde;
    // sin la firma del revival esperaría al periódico de 10 min.
    await advance(5 * MIN - 100)
    expect(h.push.calls).toHaveLength(0)
    await advance(200)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows).toHaveLength(1)
    expect(h.push.calls[0].rows[0]?.table).toBe('workouts')
    h.stop()
  })

  it('un disparo durante un ciclo en curso no arranca otro a la vez y se ejecuta después', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let first = true
    const h = await makeHarness({
      lastSyncOffsetMs: -10 * MIN,
      beforeCall: async () => {
        if (!first) return
        first = false
        await gate
      },
    })
    await h.boot()
    // El ciclo inicial (push vacío + pull) ya terminó; el último ciclo es ahora.
    await addWorkout(h.db, 1)
    await h.syncOutbox()
    await advance(5 * MIN)
    expect(h.push.calls).toHaveLength(1)
    expect(getSyncControllerSnapshot()).toMatchObject({ available: true, running: true })

    // Otra escritura y un manual durante el ciclo: nada concurrente.
    await addWorkout(h.db, 2)
    await h.syncOutbox()
    h.scheduler.syncNow()
    await flush()
    expect(h.push.calls).toHaveLength(1)

    release()
    await flush()
    await flush()
    // El manual pendiente corre al terminar y sube lo que llegó durante el ciclo.
    expect(h.push.calls).toHaveLength(2)
    expect(h.push.calls[1].rows).toHaveLength(1)
    expect(getSyncControllerSnapshot()).toMatchObject({ running: false })
    h.stop()
  })

  it('un disparo automático durante el ciclo se fusiona y corre al cumplirse los 5 min', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let blocked = true
    const h = await makeHarness({
      lastSyncOffsetMs: -10 * MIN,
      beforeCall: async () => {
        if (!blocked) return
        blocked = false
        await gate
      },
    })
    await h.boot()
    await addWorkout(h.db, 1)
    await h.syncOutbox()
    await advance(5 * MIN)
    expect(h.push.calls).toHaveLength(1)
    await addWorkout(h.db, 2)
    await h.syncOutbox()
    release()
    await flush()
    await flush()
    // Todavía no pasaron 5 min desde el inicio del ciclo en curso.
    expect(h.push.calls).toHaveLength(1)
    await advance(4 * MIN)
    expect(h.push.calls).toHaveLength(1)
    await advance(MIN)
    expect(h.push.calls).toHaveLength(2)
    expect(h.push.calls[1].rows).toHaveLength(1)
    h.stop()
  })

  it('sin conexión no corre ni programa; al volver online sincroniza lo guardado', async () => {
    online = false
    const h = await makeHarness({ lastSyncOffsetMs: -10 * MIN })
    await h.boot()
    await addWorkout(h.db, 1)
    await addWorkout(h.db, 2)
    await h.syncOutbox()
    await advance(5_000)
    await advance(10 * MIN)
    expect(h.push.calls).toHaveLength(0)

    online = true
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows).toHaveLength(2)
    h.stop()
  })

  it('un entreno que empieza a mitad de la espera aplaza el ciclo y corre al terminar', async () => {
    const h = await makeHarness({ lastSyncOffsetMs: -(5 * MIN - 10_000) })
    await h.boot()
    await addWorkout(h.db, 1)
    await h.syncOutbox()
    await advance(1_000)
    h.activeWorkout.value = true
    h.scheduler.setActiveWorkout(true)
    await flush()
    await advance(20 * MIN)
    expect(h.push.calls).toHaveLength(0)

    h.activeWorkout.value = false
    h.scheduler.setActiveWorkout(false)
    await flush()
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows).toHaveLength(1)
    h.stop()
  })

  it('manual durante un entreno queda diferido (aviso en el puente) y corre al terminar aunque el último ciclo sea reciente', async () => {
    const h = await makeHarness({ lastSyncOffsetMs: 0 })
    await h.boot()
    await addWorkout(h.db, 1)
    await h.syncOutbox()
    await advance(1_000)
    h.activeWorkout.value = true
    h.scheduler.setActiveWorkout(true)
    await flush()
    h.scheduler.syncNow()
    await flush()
    expect(h.push.calls).toHaveLength(0)
    expect(getSyncControllerSnapshot()).toMatchObject({
      available: true,
      running: false,
      manualDeferred: true,
    })
    await advance(60_000)
    expect(h.push.calls).toHaveLength(0)

    h.activeWorkout.value = false
    h.scheduler.setActiveWorkout(false)
    await flush()
    expect(h.push.calls).toHaveLength(1)
    expect(getSyncControllerSnapshot()).toMatchObject({ manualDeferred: false })
    h.stop()
  })

  it('con el lease de una app muerta, el arranque corre solo al vencer el lease y muestra estado pendiente (ni sincronizado ni sincronizando)', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await db.table('syncState').put({
      key: 'lock',
      lockOwner: 'dead-tab',
      lockExpiresAt: new Date(START + 60_000).toISOString(),
    })
    const h = await makeHarness({ accountDb: db, lastSyncOffsetMs: -10 * MIN })
    await h.boot()
    await flush()
    expect(h.push.calls).toHaveLength(0)
    expect(getSyncControllerSnapshot()).toMatchObject({ available: true, running: false })
    const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
    const outbox = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
    const view = computeSyncStatus(
      { ...(state ? { state } : {}), outbox },
      {
        nowMs: Date.now(),
        online: true,
        running: getSyncControllerSnapshot().running,
        manualDeferred: false,
        activeWorkout: false,
        sessionExpired: false,
        accountsEnabled: true,
      },
    )
    expect(view?.kind).toBe('pending')
    expect(view?.pendingCount).toBe(1)
    await advance(59_000)
    expect(h.push.calls).toHaveLength(0)
    await advance(2_000)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows.some((row) => row.table === 'workouts')).toBe(true)
    h.stop()
  })

  it('un disparo (escritura) durante el lease de una app muerta corre solo al vencer el lease', async () => {
    const db = await openAccount(ACCOUNT_A)
    await db.table('syncState').put({
      key: 'lock',
      lockOwner: 'dead-tab',
      lockExpiresAt: new Date(START + 60_000).toISOString(),
    })
    const h = await makeHarness({ accountDb: db, lastSyncOffsetMs: -10 * MIN })
    await h.boot()
    await flush()
    await advance(20_000)
    await addWorkout(db, 1)
    await h.syncOutbox()
    await advance(39_000)
    expect(h.push.calls).toHaveLength(0)
    await advance(2_000)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows).toHaveLength(1)
    h.stop()
  })

  it('«Sincronizar ahora» durante el lease no se pierde ni deja «Sincronizando…», y corre solo al vencer', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await db.table('syncState').put({
      key: 'lock',
      lockOwner: 'dead-tab',
      lockExpiresAt: new Date(START + 60_000).toISOString(),
    })
    const h = await makeHarness({ accountDb: db, lastSyncOffsetMs: 0 })
    await h.boot()
    await flush()
    expect(getSyncControllerSnapshot()).toMatchObject({ available: true, running: false })
    await advance(10_000)
    h.scheduler.syncNow()
    await flush()
    expect(h.push.calls).toHaveLength(0)
    const bridge = getSyncControllerSnapshot()
    expect(bridge).toMatchObject({ available: true, running: false })
    const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
    const outbox = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
    const view = computeSyncStatus(
      { ...(state ? { state } : {}), outbox },
      {
        nowMs: Date.now(),
        online: true,
        running: bridge.running,
        manualDeferred: false,
        activeWorkout: false,
        sessionExpired: false,
        accountsEnabled: true,
      },
    )
    expect(view?.kind).toBe('pending')
    expect(view?.pendingCount).toBe(1)
    await advance(51_000)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows.some((row) => row.table === 'workouts')).toBe(true)
    h.stop()
  })

  it('un manual que llega mientras el ciclo que choca con el lease sigue en curso no se pierde: corre al vencer el lease (cierre a mitad de subida)', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await db.table('syncState').put({
      key: 'lock',
      lockOwner: 'dead-tab',
      lockExpiresAt: new Date(START + 60_000).toISOString(),
    })
    let releaseSession: () => void = () => undefined
    const sessionGate = new Promise<void>((resolve) => {
      releaseSession = resolve
    })
    let gated = false
    const h = await makeHarness({
      accountDb: db,
      overrides: {
        getSession: async () => {
          if (!gated) {
            gated = true
            await sessionGate
          }
          return { ...SESSION_A, userId: ACCOUNT_A }
        },
      },
    })
    h.scheduler.start()
    // El ciclo de arranque queda en curso (guardia de sesión retenida) y chocará con
    // el lease de la app muerta; el pedido manual de reanudar la subida llega ahora.
    for (let i = 0; i < 400 && !gated; i += 1) {
      for (let j = 0; j < 4; j += 1) await Promise.resolve()
      await new Promise<void>((resolve) => setImmediate(resolve))
    }
    expect(gated).toBe(true)
    expect(getSyncControllerSnapshot().running).toBe(true)
    h.scheduler.syncNow()
    releaseSession()
    await flush()
    expect(h.push.calls).toHaveLength(0)
    expect(getSyncControllerSnapshot()).toMatchObject({ available: true, running: false })
    await advance(59_000)
    expect(h.push.calls).toHaveLength(0)
    await advance(2_000)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows.some((row) => row.table === 'workouts')).toBe(true)
    h.stop()
  })

  it('un reloj que retrocede no traba el mínimo: el ciclo corre a los 5 min, no en una hora', async () => {
    const h = await makeHarness({ lastSyncOffsetMs: 60 * MIN })
    await h.boot()
    expect(h.push.calls).toHaveLength(0)
    await addWorkout(h.db, 1)
    await h.syncOutbox()
    await advance(5 * MIN - 100)
    expect(h.push.calls).toHaveLength(0)
    await advance(200)
    expect(h.push.calls).toHaveLength(1)
    h.stop()
  })

  it('los reintentos nextAttemptAt despiertan un solo temporizador y respetan el mínimo', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await addWorkout(db, 2)
    let failuresLeft = 1
    let activeTimers = 0
    let maxTimers = 0
    const delays: number[] = []
    const h = await makeHarness({
      accountDb: db,
      lastSyncOffsetMs: -10 * MIN,
      beforeCall: () => {
        if (failuresLeft > 0) {
          failuresLeft -= 1
          throw new SyncPushTransportError('network', 'network')
        }
      },
      overrides: {
        setTimer: (fn, ms) => {
          activeTimers += 1
          delays.push(ms)
          maxTimers = Math.max(maxTimers, activeTimers)
          return globalThis.setTimeout(() => {
            activeTimers = Math.max(0, activeTimers - 1)
            fn()
          }, ms)
        },
        clearTimer: (id) => {
          activeTimers = Math.max(0, activeTimers - 1)
          globalThis.clearTimeout(id as ReturnType<typeof globalThis.setTimeout>)
        },
      },
    })
    await h.boot()
    await flush()
    await flush()
    expect(h.push.calls).toHaveLength(1)
    expect(maxTimers).toBeLessThanOrEqual(1)
    // El reintento (≈30-35 s) queda fusionado al mínimo de 5 min desde el ciclo.
    const lastDelay = delays[delays.length - 1]
    expect(lastDelay).toBeGreaterThanOrEqual(5 * MIN - 5_000)
    await advance(30_000)
    expect(h.push.calls).toHaveLength(1)
    await advance(5 * MIN)
    expect(h.push.calls.length).toBeGreaterThanOrEqual(2)
    expect(maxTimers).toBeLessThanOrEqual(1)
    h.stop()
  })

  it('manual durante el backoff de un 503 intenta la subida en el momento y mantiene el error visible', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    let calls = 0
    const h = await makeHarness({
      accountDb: db,
      lastSyncOffsetMs: -10 * MIN,
      overrides: {
        pushTransport: {
          async push() {
            calls += 1
            throw new SyncPushTransportError('server', 'http_503')
          },
        },
      },
    })
    await h.boot()
    await flush()
    expect(calls).toBe(1)
    h.scheduler.syncNow()
    await flush()
    expect(calls).toBe(2)
    const state = (await db.table('syncState').get('state')) as { status?: string; lastError?: string } | undefined
    expect(state?.status).toBe('retry')
    expect(state?.lastError).toBe('http_503')
    h.stop()
  })

  it('con el liveQuery real de la outbox, una escritura capturada programa el ciclo y los cambios del propio sync no', async () => {
    vi.useRealTimers()
    let clockMs = Date.now()
    let timerSeq = 0
    const timers = new Map<number, { at: number; fn: () => void }>()
    const runTimersUntil = (ms: number): void => {
      clockMs += ms
      for (const [id, timer] of [...timers.entries()].sort((a, b) => a[1].at - b[1].at)) {
        if (timer.at > clockMs) break
        timers.delete(id)
        timer.fn()
      }
    }
    const h = await makeHarness({
      lastSyncOffsetMs: -(5 * MIN - 2_000),
      liveWatch: true,
      overrides: {
        now: () => new Date(clockMs),
        setTimer: (fn, ms) => {
          const id = (timerSeq += 1)
          timers.set(id, { at: clockMs + ms, fn })
          return id
        },
        clearTimer: (id) => {
          timers.delete(id as number)
        },
      },
    })
    const waitUntil = async (cond: () => boolean, timeoutMs = 3_000): Promise<boolean> => {
      const deadline = Date.now() + timeoutMs
      while (!cond()) {
        if (Date.now() > deadline) return false
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
      return true
    }
    const debounceArmed = (): boolean =>
      [...timers.values()].some((timer) => timer.at === clockMs + 5_000)
    h.scheduler.start()
    expect(await waitUntil(() => timers.size === 1)).toBe(true)
    // La primera emisión del liveQuery real es la línea base (no dispara nada). Si
    // la escritura se cuela en esa primera emisión, se repite: la segunda ya compara
    // contra la línea base. Nada depende de un plazo fijo de reloj real.
    let wrote = false
    for (let attempt = 1; attempt <= 3 && !wrote; attempt += 1) {
      await addWorkout(h.db, attempt)
      wrote = await waitUntil(debounceArmed, 500)
    }
    // liveQuery (real) avisó del cambio de la outbox y armó el debounce de 5 s.
    expect(wrote).toBe(true)
    expect(h.push.calls).toHaveLength(0)
    runTimersUntil(4_000)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(h.push.calls).toHaveLength(0)
    runTimersUntil(1_100)
    expect(await waitUntil(() => h.push.calls.length === 1)).toBe(true)
    // El paso a sent de la outbox (cambio del propio sync) no programa otro ciclo.
    expect(await waitUntil(() => timers.size === 1)).toBe(true)
    expect([...timers.values()][0].at).toBeGreaterThanOrEqual(clockMs + 9 * MIN)
    h.stop()
  })
})

describe('S3/S4 · pestañas, cambio de cuenta y limpieza', () => {
  it('dos pestañas no hacen dos ciclos a la vez: el lock del motor frena a la segunda', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const h1 = await makeHarness({
      lastSyncOffsetMs: 0,
      overrides: { tabId: 'tab-1' },
      beforeCall: async () => {
        await gate
      },
    })
    const h2 = await makeHarness({
      lastSyncOffsetMs: 0,
      accountDb: h1.db,
      overrides: { tabId: 'tab-2' },
    })
    await h1.boot()
    await h2.boot()
    await addWorkout(h1.db, 1)
    h1.scheduler.syncNow()
    await flush()
    expect(h1.push.calls).toHaveLength(1)
    h2.scheduler.syncNow()
    await flush()
    await flush()
    expect(h2.push.calls).toHaveLength(0)
    release()
    await flush()
    await flush()
    expect(h1.push.calls).toHaveLength(1)
    expect(h2.push.calls).toHaveLength(0)
    expect(await h1.db.table('syncState').get('lock')).toBeUndefined()
    h1.stop()
    h2.stop()
  })

  it('cambiar de cuenta (o cerrar sesión) detiene listeners y temporizadores; un ciclo en vuelo no toca la otra cuenta', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const hA = await makeHarness({
      lastSyncOffsetMs: 0,
      beforeCall: async () => {
        await gate
      },
    })
    const dbB = await openAccount(ACCOUNT_B)
    await addWorkout(dbB, 1)
    const hB = await makeHarness({ accountId: ACCOUNT_B, lastSyncOffsetMs: 0, accountDb: dbB })
    await hA.boot()
    await addWorkout(hA.db, 1)
    hA.scheduler.syncNow()
    await flush()
    expect(hA.push.calls).toHaveLength(1)
    const stateBbefore = await dbB.table('syncState').get('state')

    // Cambio de cuenta: se desmonta A (stop) mientras su ciclo sigue en vuelo.
    hA.stop()
    release()
    await flush()
    await flush()

    // A no programa nada más ni escucha: ni escrituras ni online despiertan otro ciclo.
    await addWorkout(hA.db, 2)
    online = true
    window.dispatchEvent(new Event('online'))
    await advance(20 * MIN)
    expect(hA.push.calls).toHaveLength(1)
    // La base de la otra cuenta no recibió estado del ciclo de A.
    expect(await dbB.table('syncState').get('state')).toEqual(stateBbefore)
    // Al entrar en la otra cuenta, el programador arranca sobre SU base y no toca la de A.
    const stateAbefore = await hA.db.table('syncState').get('state')
    await hB.boot()
    hB.scheduler.syncNow()
    await flush()
    expect(hB.push.calls).toHaveLength(1)
    expect(await hA.db.table('syncState').get('state')).toEqual(stateAbefore)
    hB.stop()
  })

  it('sin sesión válida o con cuentas apagadas no arranca, no escucha y no ejecuta nada', async () => {
    const h = await makeHarness({ lastSyncOffsetMs: -10 * MIN })
    h.sessionValid.value = false
    h.scheduler.start()
    await flush()
    await h.syncOutbox()
    await addWorkout(h.db, 1)
    await h.syncOutbox()
    await advance(15 * MIN)
    h.scheduler.syncNow()
    await flush()
    expect(h.push.calls).toHaveLength(0)
    expect(h.scheduler.isRunning()).toBe(false)
    h.stop()

    const disabled = await makeHarness({
      lastSyncOffsetMs: -10 * MIN,
      overrides: { accountsEnabled: () => false },
    })
    disabled.scheduler.start()
    disabled.scheduler.syncNow()
    await flush()
    expect(getSyncControllerSnapshot().available).toBe(false)
    expect(disabled.push.calls).toHaveLength(0)
    disabled.stop()
  })

  it('una restauración en curso aplaza el ciclo y lo retoma al terminar', async () => {
    const h = await makeHarness({ lastSyncOffsetMs: 0 })
    await h.boot()
    await addWorkout(h.db, 1)
    await h.syncOutbox()
    beginRestoreActivity()
    h.scheduler.syncNow()
    await flush()
    await flush()
    expect(h.push.calls).toHaveLength(0)
    endRestoreActivity()
    await advance(5_000)
    expect(h.push.calls).toHaveLength(1)
    h.stop()
  })

  it('reabrir con la primera subida pendiente y el lease de una app muerta vencido no pierde el pendiente: corre al vencer el lease', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await db.table('syncState').put({
      key: 'lock',
      lockOwner: 'dead-tab',
      lockExpiresAt: new Date(START + 60_000).toISOString(),
    })
    // Sin `lastSyncAt` en syncState, como al reabrir una primera subida a medias.
    const h = await makeHarness({ accountDb: db })
    await h.boot()
    expect(h.push.calls).toHaveLength(0)
    expect(getSyncControllerSnapshot()).toMatchObject({ available: true, running: false })
    await advance(50_000)
    expect(h.push.calls).toHaveLength(0)
    await advance(11_000)
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0].rows.some((row) => row.table === 'workouts')).toBe(true)
    h.stop()
  })

  it('orden encontrado: el pedido de reanudar la primera subida no se pierde si el programador se remonta y corre al vencer el lease', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await enqueueAllSyncableRows(db, { nowIso: new Date(Date.now()).toISOString(), yieldFn: async () => {} })
    await db.table('syncState').put({
      key: 'state',
      bootstrap: { done: true, total: 1, source: 'save' },
      lastSyncAt: new Date(Date.now() - 1_000).toISOString(),
      status: 'idle',
    })
    await db.table('syncState').put({
      key: 'lock',
      lockOwner: 'dead-tab',
      lockExpiresAt: new Date(START + 60_000).toISOString(),
    })
    await writeLegacyLinkJournal({
      accountId: ACCOUNT_A,
      phase: 'uploading',
      decision: 'save',
      attemptId: 'a1',
      createdAt: new Date(START).toISOString(),
      updatedAt: new Date(START).toISOString(),
      probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: new Date(START).toISOString() },
      linkedAt: new Date(START).toISOString(),
      emptiedAt: new Date(START).toISOString(),
      upload: { total: 1, uploaded: 0, enqueuedAt: new Date(START).toISOString() },
    })
    const h = await makeHarness({ accountDb: db })
    // El proveedor pide reanudar antes de que el programador esté listo.
    requestSyncNow()
    // StrictMode: la primera instancia se detiene antes de sembrar.
    const first = h.newScheduler()
    first.start()
    first.stop()
    const second = h.newScheduler()
    second.start()
    await flush()
    expect(h.push.calls).toHaveLength(0)
    await advance(61_000)
    expect(h.push.calls.length).toBeGreaterThanOrEqual(1)
    expect(h.push.calls[0]!.rows.some((row) => row.table === 'workouts')).toBe(true)
    second.stop()
  })

  it('con sesión, en línea y la primera descarga pendiente, el primer ciclo corre en el acto aunque el último sea reciente', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await db.table('syncState').put({
      key: 'state',
      lastSyncAt: new Date(Date.now() - 1_000).toISOString(),
      status: 'idle',
    })
    await db.table('syncState').put({
      key: 'initialPullHold',
      initialPullHold: {
        pending: true,
        startedAt: new Date(Date.now()).toISOString(),
        reason: 'first_sync',
      },
    })
    const h = await makeHarness({ accountDb: db })
    await h.boot()
    expect(h.push.calls).toHaveLength(1)
    const hold = (await db.table('syncState').get('initialPullHold')) as
      | { initialPullHold?: { pending?: boolean } }
      | undefined
    expect(hold?.initialPullHold?.pending).toBe(false)
    h.stop()
  })

  it('reabrir la misma pestaña con el lock de su carga anterior no espera el lease de 60 s', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await db.table('syncState').put({
      key: 'state',
      lastSyncAt: new Date(Date.now() - 1_000).toISOString(),
      status: 'idle',
    })
    await db.table('syncState').put({
      key: 'lock',
      lockOwner: 'previous-load',
      lockExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      lockTabId: 'tab-A',
    })
    const h = await makeHarness({ accountDb: db, overrides: { tabId: 'tab-A' } })
    await h.boot()
    h.scheduler.syncNow()
    await flush()
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0]!.rows.some((row) => row.table === 'workouts')).toBe(true)
    h.stop()
  })

  it('arranca con el diario en uploading: la primera subida corre ya aunque el último ciclo sea reciente', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await enqueueAllSyncableRows(db, { nowIso: new Date(Date.now()).toISOString(), yieldFn: async () => {} })
    await db.table('syncState').put({
      key: 'state',
      bootstrap: { done: true, total: 1, source: 'save' },
      lastSyncAt: new Date(Date.now() - 1_000).toISOString(),
      status: 'idle',
    })
    await writeLegacyLinkJournal({
      accountId: ACCOUNT_A,
      phase: 'uploading',
      decision: 'save',
      attemptId: 'a1',
      createdAt: new Date(START).toISOString(),
      updatedAt: new Date(START).toISOString(),
      probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: new Date(START).toISOString() },
      linkedAt: new Date(START).toISOString(),
      emptiedAt: new Date(START).toISOString(),
      upload: { total: 1, uploaded: 0, enqueuedAt: new Date(START).toISOString() },
    })
    const h = await makeHarness({ accountDb: db })
    await h.boot()
    expect(h.push.calls).toHaveLength(1)
    expect(h.push.calls[0]!.rows.some((row) => row.table === 'workouts')).toBe(true)
    h.stop()
  })

  it('la primera subida encolada durante el vínculo dispara ya, sin esperar el mínimo de 5 min', async () => {
    const db = await openAccount(ACCOUNT_A)
    await addWorkout(db, 1)
    await db.table('syncState').put({
      key: 'state',
      lastSyncAt: new Date(Date.now() - 1_000).toISOString(),
      status: 'idle',
    })
    const h = await makeHarness({
      accountDb: db,
      overrides: {
        // Sin liveQuery: la firma de la outbox se empuja a mano en cada paso.
      },
    })
    await h.boot()
    expect(h.push.calls).toHaveLength(0)
    await enqueueAllSyncableRows(db, { nowIso: new Date(Date.now()).toISOString(), yieldFn: async () => {} })
    await h.syncOutbox()
    expect(h.push.calls).toHaveLength(1)
    h.stop()
  })

  it('invariante: mientras hay trabajo pendiente y el ciclo puede correr hay exactamente un despertar armado (secuencias aleatorias)', async () => {
    const db = await openAccount(ACCOUNT_A)
    let timers = new Map<unknown, ReturnType<typeof setTimeout>>()
    let timerSeq = 0
    const h = await makeHarness({
      accountDb: db,
      overrides: {
        setTimer: (fn, ms) => {
          const id = `timer-${(timerSeq += 1)}`
          const handle = globalThis.setTimeout(() => {
            timers.delete(id)
            fn()
          }, ms)
          timers.set(id, handle)
          return id
        },
        clearTimer: (id) => {
          const handle = timers.get(id)
          if (handle !== undefined) {
            timers.delete(id)
            globalThis.clearTimeout(handle)
          }
        },
      },
    })
    let seed = 0x5eed1234
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 0x100000000
    }
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)]!
    const assertWakeInvariant = async (label: string): Promise<void> => {
      await flush()
      const outbox = (await db.table('syncOutbox').toArray()) as SyncOutboxRow[]
      const pending = outbox.some((row) => row.status === 'pending')
      const canRun =
        online && visible && h.sessionValid.value && !h.activeWorkout.value && !h.scheduler.isRunning()
      if (pending && canRun) {
        expect(timers.size, label).toBe(1)
      }
    }
    let workoutId = 1
    let linkAttempt = 0
    const writeLinkPhase = async (phase: 'copying' | 'uploading'): Promise<void> => {
      linkAttempt += 1
      const nowIso = new Date(Date.now()).toISOString()
      await writeLegacyLinkJournal({
        accountId: ACCOUNT_A,
        phase,
        decision: 'save',
        attemptId: `att-${linkAttempt}`,
        createdAt: nowIso,
        updatedAt: nowIso,
        probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: nowIso },
        linkedAt: nowIso,
        emptiedAt: nowIso,
        ...(phase === 'uploading'
          ? { upload: { total: 1, uploaded: 0, enqueuedAt: nowIso } }
          : {}),
      })
    }
    await addWorkout(db, workoutId)
    await db.table('syncState').put({
      key: 'lock',
      lockOwner: 'dead-tab',
      lockExpiresAt: new Date(START + 45_000).toISOString(),
    })
    await h.boot()
    await assertWakeInvariant('arranque')
    for (let step = 0; step < 70; step += 1) {
      const action = pick(['write', 'manual', 'network', 'workout', 'lock', 'foreground', 'link_copying', 'link_uploading', 'wait'] as const)
      if (action === 'write') {
        workoutId += 1
        await addWorkout(db, workoutId)
        await h.syncOutbox()
      } else if (action === 'manual') {
        h.scheduler.syncNow()
      } else if (action === 'network') {
        online = !online
        window.dispatchEvent(new Event(online ? 'online' : 'offline'))
      } else if (action === 'workout') {
        h.activeWorkout.value = !h.activeWorkout.value
        h.scheduler.setActiveWorkout(h.activeWorkout.value)
      } else if (action === 'lock') {
        const expiresIn = 5_000 + Math.floor(rand() * 90_000)
        await db.table('syncState').put({
          key: 'lock',
          lockOwner: 'dead-tab',
          lockExpiresAt: new Date(Date.now() + expiresIn).toISOString(),
        })
      } else if (action === 'foreground') {
        document.dispatchEvent(new Event('visibilitychange'))
      } else if (action === 'link_copying') {
        await writeLinkPhase('copying')
      } else if (action === 'link_uploading') {
        await writeLinkPhase('uploading')
      }
      const ms = pick([0, 250, 1_000, 5_000, 15_000, 60_000, 90_000] as const)
      await advance(ms)
      await assertWakeInvariant(`paso ${step} ${action} +${ms}ms`)
    }
    h.stop()
  })

  it('la base anónima no arranca el programador', async () => {
    const anon = createDb('GymLabDB')
    const scheduler = createSyncScheduler({
      db: anon,
      getSession: async () => SESSION_A,
      accountsEnabled: () => true,
    })
    scheduler.start()
    await flush()
    expect(getSyncControllerSnapshot().available).toBe(false)
    expect(dbNameFor(ACCOUNT_A)).not.toBe('GymLabDB')
    scheduler.stop()
  })
})
