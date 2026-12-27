// F161 T8b: servicio único de pulso en vivo. Sondea readLive a ~1 Hz solo
// mientras hay un consumidor activo (entreno o prueba en Reloj), con un solo vuelo,
// señal obsoleta a los 10 s y captura compacta del entreno volcada cada 30 s.
import {
  LIVE_CAPTURE_FLUSH_MS,
  LIVE_CONNECTED_LIST_TIMEOUT_MS,
  LIVE_POLL_INTERVAL_MS,
  LIVE_SIGNAL_STALE_MS,
  appendLiveSamplesToCapture,
  normalizeConnectedList,
  normalizeConnectedPairResult,
  normalizeLiveState,
  normalizeLiveStatus,
  normalizePairResult,
  parseLiveStartedAt,
  startLiveCapture,
  trimLiveCapture,
  type LiveConnectedList,
  type LiveConnectedPairResult,
  type LiveHeartRateCapture,
  type LiveHeartRateConnectionState,
  type LiveHeartRateDevice,
  type LiveHeartRatePairResult,
  type LiveHeartRateSample,
  type LiveHeartRateSnapshot,
  type LiveHeartRateStatus,
} from '@/domain/liveHeartRate'
import { getLiveHeartRateBridge, type HeartRateBridge } from './liveHeartRateBridge'
import {
  clearLiveHeartRateCapture,
  encodeLiveHeartRateCapture,
  getDefaultLiveHeartRateCaptureStorage,
  loadLiveHeartRateCapture,
  saveLiveHeartRateCapture,
  type LiveHeartRateCaptureStorage,
} from './liveHeartRateCapture'
import {
  getLiveHeartRateCaptureEpoch,
  registerLiveHeartRateCaptureTaker,
} from '@/lib/liveHeartRateCaptureStorage'

export interface LiveHeartRateServiceDeps {
  getBridge?: () => Promise<HeartRateBridge>
  now?: () => number
  storage?: LiveHeartRateCaptureStorage | null
  listTimeoutMs?: number
}

export interface LiveHeartRateService {
  getSnapshot(): LiveHeartRateSnapshot
  subscribe(listener: (snapshot: LiveHeartRateSnapshot) => void): () => void
  refreshStatus(): Promise<LiveHeartRateStatus>
  startWorkout(startedAt: string): Promise<void>
  startTest(): Promise<void>
  stop(): Promise<void>
  stopWorkout(startedAt: string): Promise<void>
  stopTest(): Promise<void>
  reconnect(): Promise<void>
  pairDevice(showAll: boolean): Promise<LiveHeartRatePairResult>
  listConnectedDevices(): Promise<LiveConnectedList | null>
  pairConnected(ref: string): Promise<LiveConnectedPairResult>
  unpairDevice(): Promise<void>
  // Síncronos: al terminar/descartar no se espera al Bluetooth ni a storage.
  finishWorkout(): LiveHeartRateCapture | null
  finishWorkoutRaw(startedAt: string): string | null
  discardWorkout(startedAt?: string): void
}

const INITIAL_SNAPSHOT: LiveHeartRateSnapshot = {
  statusKnown: false,
  supported: false,
  bluetoothOn: false,
  permission: false,
  device: null,
  state: 'idle',
  active: false,
  bpm: null,
  stale: false,
  lastSampleAt: null,
}

const sameDevice = (a: LiveHeartRateDevice | null, b: LiveHeartRateDevice | null): boolean =>
  a === b || (a !== null && b !== null && a.name === b.name)

const sameSnapshot = (a: LiveHeartRateSnapshot, b: LiveHeartRateSnapshot): boolean =>
  a.statusKnown === b.statusKnown &&
  a.supported === b.supported &&
  a.bluetoothOn === b.bluetoothOn &&
  a.permission === b.permission &&
  sameDevice(a.device, b.device) &&
  a.state === b.state &&
  a.active === b.active &&
  a.bpm === b.bpm &&
  a.stale === b.stale &&
  a.lastSampleAt === b.lastSampleAt

const cloneCapture = (capture: LiveHeartRateCapture): LiveHeartRateCapture => ({
  startedAt: capture.startedAt,
  buckets: capture.buckets.map((bucket) => ({ ...bucket })),
  lastT: capture.lastT,
  lastSeq: capture.lastSeq,
  lastRawT: capture.lastRawT,
  maxRawT: capture.maxRawT,
})

export const createLiveHeartRateService = (
  overrides: LiveHeartRateServiceDeps = {},
): LiveHeartRateService => {
  const getBridgeFactory = overrides.getBridge ?? getLiveHeartRateBridge
  const now = overrides.now ?? Date.now
  const listTimeoutMs = overrides.listTimeoutMs ?? LIVE_CONNECTED_LIST_TIMEOUT_MS
  const storage = (): LiveHeartRateCaptureStorage | null =>
    overrides.storage !== undefined ? overrides.storage : getDefaultLiveHeartRateCaptureStorage()

  let cachedBridge: HeartRateBridge | null = null
  let bridgeQueue: Promise<unknown> = Promise.resolve()
  const resolveBridge = async (): Promise<HeartRateBridge> => {
    if (cachedBridge) return cachedBridge
    cachedBridge = await getBridgeFactory()
    return cachedBridge
  }
  const enqueueBridge = <T>(task: (bridge: HeartRateBridge) => Promise<T>): Promise<T> => {
    const run = bridgeQueue.then(async () => task(await resolveBridge()))
    bridgeQueue = run.catch(() => undefined)
    return run
  }

  let statusKnown = false
  let supported = false
  let bluetoothOn = false
  let permission = false
  let device: LiveHeartRateDevice | null = null
  let state: LiveHeartRateConnectionState = 'idle'
  let activeMode: 'workout' | 'test' | null = null
  let activeStartedAt: string | null = null
  let activeKey: string | null = null
  let liveStartedAt: number | null = null
  let lastBpm: number | null = null
  let lastSampleAt: number | null = null
  let afterSeq = 0
  let generation = 0
  let startPromise: Promise<void> | null = null
  let reconnectPromise: Promise<void> | null = null
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let flushTimer: ReturnType<typeof setTimeout> | null = null
  let readInFlightGen: number | null = null
  let liveRequested = false
  let liveStarted = false
  let capture: LiveHeartRateCapture | null = null
  let captureDirty = false
  let captureEpoch = 0
  let snapshot: LiveHeartRateSnapshot = { ...INITIAL_SNAPSHOT }
  const listeners = new Set<(next: LiveHeartRateSnapshot) => void>()

  const publish = (): void => {
    const current = now()
    const anchor = lastSampleAt ?? liveStartedAt
    const stale =
      activeMode !== null &&
      (state === 'lost' ||
        (anchor !== null && current - anchor >= LIVE_SIGNAL_STALE_MS))
    const fresh =
      activeMode !== null &&
      state === 'connected' &&
      lastBpm !== null &&
      lastSampleAt !== null &&
      current - lastSampleAt < LIVE_SIGNAL_STALE_MS
    const next: LiveHeartRateSnapshot = {
      statusKnown,
      supported,
      bluetoothOn,
      permission,
      device,
      state,
      active: activeMode !== null,
      bpm: fresh ? lastBpm : null,
      stale,
      lastSampleAt,
    }
    if (sameSnapshot(snapshot, next)) return
    snapshot = next
    for (const listener of listeners) {
      try {
        listener(next)
      } catch {
        // Un suscriptor no puede tumbar el sondeo.
      }
    }
  }

  const clearTimers = (): void => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
    if (flushTimer !== null) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
  }

  const applyStatus = (status: LiveHeartRateStatus): void => {
    statusKnown = true
    supported = status.supported
    bluetoothOn = status.bluetoothOn
    permission = status.permission
    device = status.device
    state = status.state
  }

  const flushCapture = (): void => {
    if (!capture || !captureDirty || activeMode !== 'workout') return
    if (getLiveHeartRateCaptureEpoch() !== captureEpoch) {
      captureDirty = false
      return
    }
    saveLiveHeartRateCapture(storage(), capture)
    captureDirty = false
  }

  const scheduleFlush = (): void => {
    if (flushTimer !== null) return
    flushTimer = setTimeout(() => {
      flushTimer = null
      if (activeMode !== 'workout' || !capture) return
      flushCapture()
      scheduleFlush()
    }, LIVE_CAPTURE_FLUSH_MS)
  }

  const pollOnce = async (gen: number): Promise<void> => {
    if (readInFlightGen === gen || gen !== generation || activeMode === null) return
    if (!liveStarted) return
    readInFlightGen = gen
    try {
      const bridge = await resolveBridge()
      const result = await bridge.readLive({ afterSeq })
      if (gen !== generation || activeMode === null) return
      state = normalizeLiveState(result.state)
      const samples: readonly LiveHeartRateSample[] = result.samples ?? []
      for (const sample of samples) {
        if (sample.seq > afterSeq) afterSeq = sample.seq
      }
      let newest: LiveHeartRateSample | null = null
      for (const sample of samples) {
        // El seq nativo ordena las muestras aunque el reloj del teléfono retroceda.
        if (!newest || sample.seq > newest.seq) newest = sample
      }
      if (newest) {
        lastBpm = newest.bpm
        lastSampleAt = newest.t
      }
      if (
        activeMode === 'workout' &&
        capture !== null &&
        activeStartedAt === capture.startedAt
      ) {
        const next = appendLiveSamplesToCapture(capture, samples)
        if (next !== capture) {
          capture = next
          captureDirty = true
        }
      }
      publish()
    } catch {
      if (gen === generation) {
        state = 'lost'
        publish()
      }
    } finally {
      if (readInFlightGen === gen) readInFlightGen = null
    }
  }

  const startPolling = (gen: number): void => {
    if (pollTimer !== null) clearTimeout(pollTimer)
    pollTimer = setTimeout(() => {
      pollTimer = null
      if (gen !== generation || activeMode === null) return
      publish()
      void pollOnce(gen)
      startPolling(gen)
    }, LIVE_POLL_INTERVAL_MS)
  }

  const beginLive = async (gen: number): Promise<void> => {
    liveRequested = true
    let nextState: LiveHeartRateConnectionState = 'lost'
    try {
      const result = await enqueueBridge(async (bridge) => {
        if (gen !== generation) return { state: 'idle' as const }
        return bridge.startLive()
      })
      if (gen !== generation) return
      nextState = normalizeLiveState(result.state)
      liveStarted = true
    } catch {
      if (gen !== generation) return
      liveStarted = false
      nextState = 'lost'
    }
    state = nextState
    publish()
    if (gen !== generation || activeMode === null) return
    startPolling(gen)
    await pollOnce(gen)
  }

  const stopNativeLive = async (): Promise<void> => {
    const shouldCall = liveRequested || liveStarted
    liveRequested = false
    liveStarted = false
    if (!shouldCall || !cachedBridge) return
    try {
      await enqueueBridge(async (bridge) => bridge.stopLive())
    } catch {
      // Un fallo del plugin al detenerse no deja timers ni bloquea la UI.
    }
  }

  const endCapture = (clearStorage: boolean): LiveHeartRateCapture | null => {
    const result =
      activeMode === 'workout' && capture !== null ? cloneCapture(capture) : null
    if (clearStorage) {
      // Solo limpia la clave si sigue siendo la época de esta sesión; una sesión
      // nueva ya la invalidó y no debe perder su captura.
      if (captureEpoch === getLiveHeartRateCaptureEpoch()) {
        clearLiveHeartRateCapture(storage())
      }
    } else if (capture && captureDirty) {
      flushCapture()
    }
    capture = null
    captureDirty = false
    return result
  }

  const startConsumer = (mode: 'workout' | 'test', startedAt?: string): Promise<void> => {
    if (mode === 'workout' && !startedAt) return Promise.resolve()
    const key = mode === 'workout' ? `workout:${startedAt ?? ''}` : 'test'
    if (activeKey === key && startPromise) return startPromise
    if (activeKey === key && activeMode !== null && (pollTimer !== null || liveStarted)) {
      return Promise.resolve()
    }

    const run = async (): Promise<void> => {
      const gen = ++generation
      clearTimers()
      if (activeMode !== null) void stopNativeLive()
      activeMode = mode
      activeStartedAt = startedAt ?? null
      activeKey = key
      liveStartedAt = now()
      lastBpm = null
      lastSampleAt = null
      capture = null
      captureDirty = false
      liveStarted = false
      liveRequested = false
      state = 'idle'
      publish()

      try {
        const status = normalizeLiveStatus(await (await resolveBridge()).getLiveStatus())
        if (gen !== generation) return
        applyStatus(status)
        if (!status.supported || status.device === null) {
          publish()
          return
        }
        if (mode === 'workout' && startedAt && parseLiveStartedAt(startedAt) !== null) {
          const loaded = loadLiveHeartRateCapture(storage(), startedAt)
          if (loaded) {
            capture = loaded
            captureEpoch = getLiveHeartRateCaptureEpoch()
          } else {
            // Sesión nueva (o sin captura reanudable): invalida claves viejas y
            // sube la época para bloquear volcados tardíos de servicios anteriores.
            clearLiveHeartRateCapture(storage())
            captureEpoch = getLiveHeartRateCaptureEpoch()
            capture = startLiveCapture(startedAt)
          }
          captureDirty = false
          scheduleFlush()
        }
        state = 'connecting'
        liveStartedAt = now()
        publish()
        await beginLive(gen)
      } catch {
        if (gen === generation) {
          statusKnown = true
          supported = false
          state = 'idle'
          publish()
        }
      }
    }

    startPromise = run()
    const current = startPromise
    void current.finally(() => {
      if (startPromise === current) startPromise = null
    })
    return current
  }

  const startWorkout = (startedAt: string): Promise<void> =>
    startConsumer('workout', startedAt)
  const startTest = (): Promise<void> => startConsumer('test')

  const stopWorkout = async (startedAt: string): Promise<void> => {
    if (activeMode !== 'workout' || activeStartedAt !== startedAt) return
    await stop()
  }

  const stopTest = async (): Promise<void> => {
    if (activeMode !== 'test') return
    await stop()
  }

  const stop = async (): Promise<void> => {
    readInFlightGen = null
    generation += 1
    clearTimers()
    if (activeMode === 'workout' && capture && captureDirty) flushCapture()
    endCapture(false)
    activeMode = null
    activeStartedAt = null
    activeKey = null
    liveStartedAt = null
    lastBpm = null
    lastSampleAt = null
    state = 'idle'
    publish()
    await stopNativeLive()
  }

  const reconnect = async (): Promise<void> => {
    if (activeMode === null || !supported || device === null) return
    if (reconnectPromise) return reconnectPromise
    const gen = ++generation
    clearTimers()
    lastBpm = null
    lastSampleAt = null
    liveStartedAt = now()
    state = 'connecting'
    publish()
    reconnectPromise = (async () => {
      try {
        await stopNativeLive()
        if (gen !== generation || activeMode === null) return
        liveRequested = true
        const result = await enqueueBridge(async (bridge) => {
          if (gen !== generation) return { state: 'idle' as const }
          return bridge.startLive()
        })
        if (gen !== generation) return
        liveStarted = true
        state = normalizeLiveState(result.state)
        publish()
        if (gen !== generation || activeMode === null) return
        startPolling(gen)
        await pollOnce(gen)
      } catch {
        if (gen === generation) {
          liveStarted = false
          state = 'lost'
          publish()
        }
      } finally {
        reconnectPromise = null
      }
    })()
    return reconnectPromise
  }

  const refreshStatus = async (): Promise<LiveHeartRateStatus> => {
    const bridge = await resolveBridge()
    const status = normalizeLiveStatus(await bridge.getLiveStatus())
    applyStatus(status)
    publish()
    return status
  }

  const pairDevice = async (showAll: boolean): Promise<LiveHeartRatePairResult> => {
    const bridge = await resolveBridge()
    const raw = await bridge.pairDevice({ showAll })
    const result = normalizePairResult(raw)
    if (result.result === 'paired') {
      try {
        const status = normalizeLiveStatus(await bridge.getLiveStatus())
        applyStatus(status)
        if (status.device === null && result.device) {
          device = result.device
          statusKnown = true
          supported = true
        }
      } catch {
        if (result.device) {
          statusKnown = true
          supported = true
          device = result.device
        }
      }
      publish()
    }
    return result
  }

  // El listado es de solo lectura para el servicio: no altera snapshot, timers ni
  // la conexión en vivo. Cualquier fallo, método ausente o timeout devuelve null
  // para que la UI caiga al buscador del sistema.
  const listConnectedDevices = async (): Promise<LiveConnectedList | null> => {
    let timer: ReturnType<typeof setTimeout> | null = null
    try {
      const pending = (async () => {
        const bridge = await resolveBridge()
        if (typeof bridge.listConnectedDevices !== 'function') {
          throw new Error('listConnectedDevices no disponible')
        }
        return normalizeConnectedList(await bridge.listConnectedDevices())
      })()
      return await Promise.race([
        pending,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), listTimeoutMs)
        }),
      ])
    } catch {
      return null
    } finally {
      if (timer !== null) clearTimeout(timer)
    }
  }

  const pairConnected = async (ref: string): Promise<LiveConnectedPairResult> => {
    const bridge = await resolveBridge()
    const raw = await bridge.pairConnected({ ref })
    const result = normalizeConnectedPairResult(raw)
    if (result.result === 'paired') {
      try {
        const status = normalizeLiveStatus(await bridge.getLiveStatus())
        applyStatus(status)
        if (status.device === null && result.device) {
          device = result.device
          statusKnown = true
          supported = true
        }
      } catch {
        if (result.device) {
          statusKnown = true
          supported = true
          device = result.device
        }
      }
      publish()
    }
    return result
  }

  const unpairDevice = async (): Promise<void> => {
    generation += 1
    clearTimers()
    endCapture(false)
    activeMode = null
    activeStartedAt = null
    activeKey = null
    liveStartedAt = null
    lastBpm = null
    lastSampleAt = null
    const wasLive = liveRequested || liveStarted
    liveRequested = false
    liveStarted = false
    if (wasLive && cachedBridge) {
      try {
        await enqueueBridge(async (bridge) => bridge.stopLive())
      } catch {
        // El unpair nativo también detiene la conexión.
      }
    }
    try {
      await enqueueBridge(async (bridge) => bridge.unpairDevice())
      statusKnown = true
      device = null
      state = 'idle'
      publish()
    } catch (error) {
      state = 'idle'
      publish()
      throw error
    }
  }

  const finishWorkout = (): LiveHeartRateCapture | null => {
    readInFlightGen = null
    generation += 1
    clearTimers()
    const result = endCapture(true)
    activeMode = null
    activeStartedAt = null
    activeKey = null
    liveStartedAt = null
    lastBpm = null
    lastSampleAt = null
    state = 'idle'
    void stopNativeLive()
    publish()
    return result
  }

  const finishWorkoutRaw = (startedAt: string): string | null => {
    if (
      activeMode !== 'workout' ||
      activeStartedAt !== startedAt ||
      capture === null ||
      capture.startedAt !== startedAt
    ) {
      return null
    }
    const trimmed = trimLiveCapture(capture)
    const raw =
      trimmed && trimmed.buckets.length > 0 ? encodeLiveHeartRateCapture(trimmed) : null
    finishWorkout()
    return raw
  }

  const discardWorkout = (startedAt?: string): void => {
    if (
      startedAt !== undefined &&
      (activeMode !== 'workout' || activeStartedAt !== startedAt)
    ) {
      return
    }
    readInFlightGen = null
    generation += 1
    clearTimers()
    endCapture(true)
    activeMode = null
    activeStartedAt = null
    activeKey = null
    liveStartedAt = null
    lastBpm = null
    lastSampleAt = null
    state = 'idle'
    void stopNativeLive()
    publish()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    refreshStatus,
    startWorkout,
    startTest,
    stop,
    stopWorkout,
    stopTest,
    reconnect,
    pairDevice,
    listConnectedDevices,
    pairConnected,
    unpairDevice,
    finishWorkout,
    finishWorkoutRaw,
    discardWorkout,
  }
}

export const liveHeartRateService = createLiveHeartRateService()

// El cierre del entreno toma la captura en memoria de forma síncrona aunque el
// chunk de guardado todavía no se haya importado.
registerLiveHeartRateCaptureTaker((startedAt) => liveHeartRateService.finishWorkoutRaw(startedAt))

export const getLiveHeartRateSnapshot = (): LiveHeartRateSnapshot =>
  liveHeartRateService.getSnapshot()
export const subscribeLiveHeartRate = (
  listener: (snapshot: LiveHeartRateSnapshot) => void,
): (() => void) => liveHeartRateService.subscribe(listener)
