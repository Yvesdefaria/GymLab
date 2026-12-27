// Propósito: Pulso en vivo puro: filtrado 25–250 lpm, captura por cubos de 10 s acotada a 12 h, resumen con media/máximo/muestras, minutos cubiertos, curva que se corta en huecos > 2 min y puntos ≤ 120 sin cortes falsos al reducir.
// Cubre: Fase 161 T8b (S10, S11) · Ejecutar: npx vitest run tests/unit/domain/wearables/liveHeartRate.test.ts
import { describe, expect, it } from 'vitest'
import {
  LIVE_CAPTURE_BUCKET_MS,
  LIVE_CONNECTED_LIST_TIMEOUT_MS,
  LIVE_CURVE_MAX_GAP_MS,
  LIVE_HEART_RATE_SOURCE,
  appendLiveSamplesToCapture,
  buildLiveHeartRateSummary,
  chipStateOf,
  decideConnectedDevices,
  joinLiveDeviceNames,
  liveDeviceDisplayName,
  normalizeConnectedList,
  normalizeConnectedPairResult,
  normalizeLiveStatus,
  normalizePairResult,
  startLiveCapture,
  trimLiveCapture,
  type LiveHeartRateSnapshot,
} from '@/domain/liveHeartRate'
import { MAX_HEART_RATE_POINTS, MAX_WORKOUT_HEART_RATE_MS } from '@/domain/wearables'

const START_MS = Date.parse('2026-12-24T10:00:00.000Z')
const START_ISO = new Date(START_MS).toISOString()
const MIN = 60_000

const sample = (offsetMs: number, bpm: number, seq = 1) => ({
  seq,
  t: START_MS + offsetMs,
  bpm,
})

const snapshot = (
  over: Partial<LiveHeartRateSnapshot> = {},
): LiveHeartRateSnapshot => ({
  statusKnown: true,
  supported: true,
  bluetoothOn: true,
  permission: true,
  device: { name: 'HR Watch' },
  state: 'connected',
  active: true,
  bpm: 120,
  stale: false,
  lastSampleAt: START_MS,
  ...over,
})

describe('normalización del contrato nativo', () => {
  it('normaliza estado parcial y rechaza estados/resultados desconocidos', () => {
    expect(normalizeLiveStatus(null)).toEqual({
      supported: false,
      bluetoothOn: false,
      permission: false,
      device: null,
      state: 'idle',
    })
    expect(
      normalizeLiveStatus({
        supported: 1,
        bluetoothOn: true,
        permission: 'yes',
        device: { name: 'Banda H10' },
        state: 'connected',
      }),
    ).toEqual({
      supported: true,
      bluetoothOn: true,
      permission: false,
      device: { name: 'Banda H10' },
      state: 'connected',
    })
    expect(normalizeLiveStatus({ state: 'raro', device: { name: '' } })).toMatchObject({
      device: { name: '' },
      state: 'idle',
    })
    // Un dispositivo vinculado sin nombre cuenta como vinculado; jamás se descarta.
    expect(normalizeLiveStatus({ supported: true, device: { name: '' } }).device).toEqual({ name: '' })
    expect(normalizePairResult({ result: 'paired', device: { name: '' } })).toEqual({
      result: 'paired',
      device: { name: '' },
    })
    expect(normalizePairResult({ result: 'paired', device: { name: 'HR' } })).toEqual({
      result: 'paired',
      device: { name: 'HR' },
    })
    expect(normalizePairResult({ result: 'inventado' })).toEqual({
      result: 'unsupported',
      device: null,
    })
    expect(normalizeLiveStatus({ state: 'noHeartRate', device: { name: 'Reloj' } }).state).toBe(
      'noHeartRate',
    )
  })
})

describe('contrato de ya conectados y pairConnected', () => {
  it('normaliza la lista conectada, tolera nombre vacío, descarta refs inválidos y desconocidos a unknown', () => {
    // Incluye el rato que el usuario tarda en responder el diálogo de permiso.
    expect(LIVE_CONNECTED_LIST_TIMEOUT_MS).toBe(120_000)
    expect(normalizeConnectedList(null)).toEqual({ permission: false, bluetoothOn: false, devices: [] })
    expect(
      normalizeConnectedList({
        permission: true,
        bluetoothOn: 1,
        devices: [
          { ref: 'c1', name: 'EF18', heartRate: 'yes' },
          { ref: 'c2', name: '', heartRate: 'no' },
          { ref: 'c3', name: 'Raro', heartRate: 'quizas' },
          { ref: 'c1', name: 'Duplicado', heartRate: 'yes' },
          { ref: '', name: 'Sin ref', heartRate: 'yes' },
          null,
        ],
      }),
    ).toEqual({
      permission: true,
      bluetoothOn: true,
      devices: [
        { ref: 'c1', name: 'EF18', heartRate: 'yes' },
        { ref: 'c2', name: '', heartRate: 'no' },
        { ref: 'c3', name: 'Raro', heartRate: 'unknown' },
      ],
    })
    expect(
      normalizeConnectedList({ permission: false, bluetoothOn: true, devices: 'no' }),
    ).toEqual({ permission: false, bluetoothOn: true, devices: [] })
  })

  it('normaliza pairConnected y solo devuelve device si quedó paired (incluso sin nombre)', () => {
    expect(normalizeConnectedPairResult({ result: 'paired', device: { name: '' } })).toEqual({
      result: 'paired',
      device: { name: '' },
    })
    expect(normalizeConnectedPairResult({ result: 'notFound', device: { name: 'EF18' } })).toEqual({
      result: 'notFound',
      device: null,
    })
    expect(normalizeConnectedPairResult({ result: 'bluetoothOff' })).toEqual({
      result: 'bluetoothOff',
      device: null,
    })
    expect(normalizeConnectedPairResult({ result: 'permissionDenied' })).toEqual({
      result: 'permissionDenied',
      device: null,
    })
    expect(normalizeConnectedPairResult({ result: 'inventado' })).toEqual({
      result: 'notFound',
      device: null,
    })
  })

  it('decide offer/noneShare/search y usa el nombre de reemplazo para dispositivos sin nombre', () => {
    expect(decideConnectedDevices([])).toEqual({ kind: 'search' })
    expect(
      decideConnectedDevices([
        { ref: 'c1', name: 'EF18', heartRate: 'yes' },
        { ref: 'c2', name: '', heartRate: 'no' },
        { ref: 'c3', name: 'Banda', heartRate: 'unknown' },
      ]),
    ).toEqual({
      kind: 'offer',
      devices: [
        { ref: 'c1', name: 'EF18', heartRate: 'yes' },
        { ref: 'c3', name: 'Banda', heartRate: 'unknown' },
      ],
    })
    expect(
      decideConnectedDevices([
        { ref: 'c2', name: '', heartRate: 'no' },
        { ref: 'c4', name: 'Auriculares', heartRate: 'no' },
      ]),
    ).toEqual({
      kind: 'noneShare',
      devices: [
        { ref: 'c2', name: '', heartRate: 'no' },
        { ref: 'c4', name: 'Auriculares', heartRate: 'no' },
      ],
    })
    expect(liveDeviceDisplayName('', 'Dispositivo sin nombre')).toBe('Dispositivo sin nombre')
    expect(liveDeviceDisplayName('  ', 'Dispositivo sin nombre')).toBe('Dispositivo sin nombre')
    expect(liveDeviceDisplayName(' EF18 ', 'Dispositivo sin nombre')).toBe(' EF18 ')
    expect(joinLiveDeviceNames([], 'y')).toBe('')
    expect(joinLiveDeviceNames(['EF18'], 'y')).toBe('EF18')
    expect(joinLiveDeviceNames(['EF18', 'Banda'], 'y')).toBe('EF18 y Banda')
    expect(joinLiveDeviceNames(['EF18', 'Banda', 'Pulsera'], 'y')).toBe('EF18, Banda y Pulsera')
  })
})

describe('captura compacta de muestras', () => {
  it('agrupa por cubos de 10 s, descarta 0/fuera de 25–250, anteriores al inicio y más allá de 12 h', () => {
    let capture = startLiveCapture(START_ISO)
    capture = appendLiveSamplesToCapture(capture, [
      sample(-1_000, 120, 1),
      sample(1_000, 0, 2),
      sample(2_000, 24, 3),
      sample(3_000, 251, 4),
      sample(4_000, 100, 5),
      sample(5_000, 140, 6),
      sample(9_999, 120, 7),
      sample(10_000, 130, 8),
      sample(MAX_WORKOUT_HEART_RATE_MS + 1, 150, 9),
    ])
    expect(capture.buckets).toEqual([
      { t: START_MS, sum: 360, count: 3, max: 140 },
      { t: START_MS + LIVE_CAPTURE_BUCKET_MS, sum: 130, count: 1, max: 130 },
    ])
    expect(capture.lastT).toBe(START_MS + 10_000)
    expect(capture.lastSeq).toBe(8)
    // Releer las mismas muestras (reanudación tras matar la app) no duplica.
    expect(appendLiveSamplesToCapture(capture, [sample(5_000, 140, 6)])).toBe(capture)
  })

  it('ordena y deduplica por seq nativo: una muestra repetida con otro valor no duplica ni altera', () => {
    let capture = startLiveCapture(START_ISO)
    capture = appendLiveSamplesToCapture(capture, [
      sample(20_000, 130, 2),
      sample(10_000, 120, 1),
      sample(10_500, 199, 1),
      sample(10_000, 120, 1),
    ])
    expect(capture.buckets).toEqual([
      { t: START_MS + 10_000, sum: 120, count: 1, max: 120 },
      { t: START_MS + 20_000, sum: 130, count: 1, max: 130 },
    ])
    expect(capture.lastSeq).toBe(2)
  })

  it('reloj del teléfono atrasado a mitad del entreno: conserva las muestras, sin duraciones negativas y con minutos honestos', () => {
    let capture = startLiveCapture(START_ISO)
    capture = appendLiveSamplesToCapture(capture, [sample(30 * MIN, 120, 1)])
    // El reloj retrocede una hora: la muestra 2 sigue siendo más nueva por seq.
    capture = appendLiveSamplesToCapture(capture, [sample(20 * MIN, 130, 2)])
    expect(capture.buckets).toEqual([
      { t: START_MS + 30 * MIN, sum: 250, count: 2, max: 130 },
    ])
    expect(capture.lastT).toBe(START_MS + 30 * MIN)
    // El reloj sigue avanzando desde su nueva hora: el tiempo transcurrido real cuenta.
    capture = appendLiveSamplesToCapture(capture, [sample(21 * MIN, 140, 3)])
    // Releer muestras viejas del búfer nativo tras el retroceso no las duplica.
    capture = appendLiveSamplesToCapture(capture, [
      sample(30 * MIN, 120, 1),
      sample(20 * MIN, 130, 2),
      sample(21 * MIN, 140, 3),
    ])
    const summary = buildLiveHeartRateSummary(
      START_ISO,
      new Date(START_MS + 60 * MIN).toISOString(),
      capture,
    )!
    expect(summary.sampleCount).toBe(3)
    expect(summary.coveredMinutes).toBe(2)
    const times = summary.points.map((point) => point.t)
    expect(times).toEqual([...times].sort((a, b) => a - b))
    expect(summary.points[0]!.t).toBe(START_MS + 30 * MIN)
    expect(summary.points[summary.points.length - 1]!.t).toBe(START_MS + 31 * MIN)
  })

  it('un proceso nativo nuevo con seq reiniciado acepta muestras posteriores sin perderlas', () => {
    let capture = startLiveCapture(START_ISO)
    capture = appendLiveSamplesToCapture(capture, [sample(10_000, 120, 50)])
    capture = appendLiveSamplesToCapture(capture, [sample(20_000, 130, 1)])
    expect(capture.buckets.reduce((total, bucket) => total + bucket.count, 0)).toBe(2)
    expect(capture.lastSeq).toBe(1)
  })

  it('trim acota a la ventana de 12 h y descarta cubos inválidos', () => {
    const capture = trimLiveCapture({
      startedAt: START_ISO,
      buckets: [
        { t: START_MS - LIVE_CAPTURE_BUCKET_MS, sum: 100, count: 1, max: 100 },
        { t: START_MS, sum: 100, count: 1, max: 100 },
        { t: START_MS + MAX_WORKOUT_HEART_RATE_MS, sum: 110, count: 1, max: 110 },
        { t: START_MS + MAX_WORKOUT_HEART_RATE_MS + LIVE_CAPTURE_BUCKET_MS, sum: 120, count: 1, max: 120 },
        { t: START_MS + LIVE_CAPTURE_BUCKET_MS, sum: -5, count: 1, max: 100 },
      ],
      lastT: START_MS + MAX_WORKOUT_HEART_RATE_MS + 5000,
      lastSeq: 9,
      lastRawT: START_MS + MAX_WORKOUT_HEART_RATE_MS + 5000,
      maxRawT: START_MS + MAX_WORKOUT_HEART_RATE_MS + 5000,
    })
    expect(capture).not.toBeNull()
    expect(capture!.buckets.map((bucket) => bucket.t)).toEqual([
      START_MS,
      START_MS + MAX_WORKOUT_HEART_RATE_MS,
    ])
    expect(capture!.lastT).toBe(START_MS + MAX_WORKOUT_HEART_RATE_MS)
    expect(capture!.lastSeq).toBe(9)
    expect(
      trimLiveCapture({
        startedAt: 'no-es-fecha',
        buckets: [],
        lastT: null,
        lastSeq: null,
        lastRawT: null,
        maxRawT: null,
      }),
    ).toBeNull()
  })
})

describe('resumen de pulso en vivo', () => {
  it('calcula media ponderada, máximo y muestras antes de reducir, y minutos distintos cubiertos', () => {
    let capture = startLiveCapture(START_ISO)
    capture = appendLiveSamplesToCapture(capture, [
      sample(0, 100, 1),
      sample(10_000, 140, 2),
      sample(20_000, 120, 3),
      sample(60_000, 150, 4),
      sample(120_000, 110, 5),
    ])
    const summary = buildLiveHeartRateSummary(START_ISO, new Date(START_MS + 5 * MIN).toISOString(), capture)!
    expect(summary).toMatchObject({
      source: LIVE_HEART_RATE_SOURCE,
      avgBpm: Math.round((100 + 140 + 120 + 150 + 110) / 5),
      maxBpm: 150,
      sampleCount: 5,
      coveredMinutes: 3,
      curveKind: 'sparse',
    })
    expect(summary.points.length).toBeLessThanOrEqual(MAX_HEART_RATE_POINTS)
    expect(summary.points[0]).toEqual({ t: START_MS, bpm: 100 })
  })

  it('curva con muestras continuas y corta la línea donde falta más de 2 min', () => {
    let capture = startLiveCapture(START_ISO)
    const samples: { seq: number; t: number; bpm: number }[] = []
    let seq = 1
    // 4 min continuos (cada 10 s), hueco de 3 min, 4 min continuos.
    for (let offset = 0; offset < 4 * MIN; offset += LIVE_CAPTURE_BUCKET_MS) {
      samples.push({ seq: seq++, t: START_MS + offset, bpm: 120 + (offset % 20) })
    }
    for (let offset = 7 * MIN; offset < 11 * MIN; offset += LIVE_CAPTURE_BUCKET_MS) {
      samples.push({ seq: seq++, t: START_MS + offset, bpm: 130 + (offset % 20) })
    }
    capture = appendLiveSamplesToCapture(capture, samples)
    const summary = buildLiveHeartRateSummary(
      START_ISO,
      new Date(START_MS + 12 * MIN).toISOString(),
      capture,
    )!
    expect(summary.curveKind).toBe('curve')
    expect(summary.sampleCount).toBe(samples.length)
    expect(summary.coveredMinutes).toBe(8)
    const breaks = summary.points.filter((point) => point.breakBefore)
    expect(breaks).toHaveLength(1)
    const breakPoint = breaks[0]!
    expect(breakPoint.t).toBe(START_MS + 7 * MIN)
    expect(breakPoint.t - summary.points[summary.points.indexOf(breakPoint) - 1]!.t).toBeGreaterThan(
      LIVE_CURVE_MAX_GAP_MS,
    )
  })

  it('reduce a ≤120 puntos sin inventar cortes por el downsampling en una sesión continua larga', () => {
    let capture = startLiveCapture(START_ISO)
    const samples: { seq: number; t: number; bpm: number }[] = []
    // 6 h continuas cada 10 s: 2160 cubos > 120 puntos.
    for (let offset = 0, seq = 1; offset < 6 * 60 * MIN; offset += LIVE_CAPTURE_BUCKET_MS, seq++) {
      samples.push({ seq, t: START_MS + offset, bpm: 125 })
    }
    capture = appendLiveSamplesToCapture(capture, samples)
    const summary = buildLiveHeartRateSummary(
      START_ISO,
      new Date(START_MS + 6 * 60 * MIN).toISOString(),
      capture,
    )!
    expect(summary.points.length).toBe(MAX_HEART_RATE_POINTS)
    expect(summary.curveKind).toBe('curve')
    expect(summary.points.some((point) => point.breakBefore)).toBe(false)
  })

  it('un hueco lejano sobrevive a la reducción de puntos', () => {
    let capture = startLiveCapture(START_ISO)
    const samples: { seq: number; t: number; bpm: number }[] = []
    let seq = 1
    for (let offset = 0; offset < 2 * 60 * MIN; offset += LIVE_CAPTURE_BUCKET_MS) {
      samples.push({ seq: seq++, t: START_MS + offset, bpm: 120 })
    }
    const gapStart = 2 * 60 * MIN + 3 * MIN
    for (let offset = gapStart; offset < 4 * 60 * MIN + 3 * MIN; offset += LIVE_CAPTURE_BUCKET_MS) {
      samples.push({ seq: seq++, t: START_MS + offset, bpm: 130 })
    }
    capture = appendLiveSamplesToCapture(capture, samples)
    const summary = buildLiveHeartRateSummary(
      START_ISO,
      new Date(START_MS + 5 * 60 * MIN).toISOString(),
      capture,
    )!
    expect(summary.points.length).toBe(MAX_HEART_RATE_POINTS)
    expect(summary.points.filter((point) => point.breakBefore)).toHaveLength(1)
  })

  it('sin muestras o con captura de otra sesión no inventa resumen', () => {
    expect(
      buildLiveHeartRateSummary(
        START_ISO,
        new Date(START_MS + 60 * MIN).toISOString(),
        startLiveCapture(START_ISO),
      ),
    ).toBeNull()
    const other = startLiveCapture(new Date(START_MS + 5 * MIN).toISOString())
    expect(
      buildLiveHeartRateSummary(
        START_ISO,
        new Date(START_MS + 60 * MIN).toISOString(),
        other,
      ),
    ).toBeNull()
  })
})

describe('estado visible del chip', () => {
  it('oculta sin dispositivo o sin soporte y distingue conectar, valor y sin señal', () => {
    expect(chipStateOf(snapshot({ device: null }), true)).toBe('hidden')
    expect(chipStateOf(snapshot({ supported: false }), true)).toBe('hidden')
    expect(chipStateOf(snapshot({ state: 'connecting', bpm: null }), true)).toBe('connecting')
    expect(chipStateOf(snapshot({ bpm: 128 }), true)).toBe('value')
    expect(chipStateOf(snapshot({ bpm: null, stale: true }), true)).toBe('noSignal')
    expect(chipStateOf(snapshot({ state: 'lost', bpm: null }), true)).toBe('noSignal')
    expect(chipStateOf(snapshot({ state: 'connecting', bpm: null, stale: true }), true)).toBe(
      'noSignal',
    )
    expect(chipStateOf(snapshot({ state: 'idle', active: false, stale: false }), true)).toBe('hidden')
    expect(chipStateOf(snapshot({ state: 'noHeartRate', bpm: null, stale: true }), true)).toBe(
      'noHeartRate',
    )
  })
})
