// Propósito: Persistencia compacta de la captura en vivo: codec validado, clave registrada con política de reset, tolerancia a storage ausente/corrupto y corte a 12 h.
// Cubre: Fase 161 T8b (S10) · Ejecutar: npx vitest run tests/unit/data/wearables/liveHeartRateCapture.test.ts
import { describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS, STORAGE_KEY_POLICY } from '@/contracts/storage'
import {
  decodeLiveHeartRateCapture,
  encodeLiveHeartRateCapture,
  loadLiveHeartRateCapture,
  saveLiveHeartRateCapture,
  type LiveHeartRateCaptureStorage,
} from '@/data/liveHeartRateCapture'
import { LIVE_HEART_RATE_CAPTURE_STORAGE_KEY } from '@/lib/liveHeartRateCaptureStorage'
import { startLiveCapture, appendLiveSamplesToCapture } from '@/domain/liveHeartRate'

const START_ISO = '2026-12-24T10:00:00.000Z'
const START_MS = Date.parse(START_ISO)

const memoryStorage = (): LiveHeartRateCaptureStorage & { map: Map<string, string> } => {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

describe('clave de storage de la captura', () => {
  it('está registrada en contracts/storage con reset de fábrica', () => {
    expect(LIVE_HEART_RATE_CAPTURE_STORAGE_KEY).toBe(STORAGE_KEYS.liveHeartRateCapture)
    expect(STORAGE_KEY_POLICY.liveHeartRateCapture).toEqual({ area: 'local', onReset: true })
  })
})

describe('codec compacto de captura', () => {
  it('ida y vuelta conserva inicio, cubos y última muestra con formato compacto', () => {
    const capture = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
      { seq: 1, t: START_MS, bpm: 120 },
      { seq: 2, t: START_MS + 10_000, bpm: 150 },
    ])
    const encoded = encodeLiveHeartRateCapture(capture)
    expect(encoded.length).toBeLessThan(200)
    expect(encodeLiveHeartRateCapture(capture)).toBe(
      encodeLiveHeartRateCapture(decodeLiveHeartRateCapture(encoded)!),
    )
    expect(decodeLiveHeartRateCapture(encoded)).toEqual(capture)
  })

  it('ida y vuelta conserva el reloj atrasado (hora cruda y máxima) para seguir sin duplicar', () => {
    let capture = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
      { seq: 1, t: START_MS + 30 * 60_000, bpm: 120 },
    ])
    capture = appendLiveSamplesToCapture(capture, [
      { seq: 2, t: START_MS + 20 * 60_000, bpm: 130 },
    ])
    const decoded = decodeLiveHeartRateCapture(encodeLiveHeartRateCapture(capture))!
    expect(decoded).toEqual(capture)
    const replayed = appendLiveSamplesToCapture(decoded, [
      { seq: 1, t: START_MS + 30 * 60_000, bpm: 120 },
      { seq: 2, t: START_MS + 20 * 60_000, bpm: 130 },
      { seq: 3, t: START_MS + 21 * 60_000, bpm: 140 },
    ])
    expect(replayed.buckets.reduce((total, bucket) => total + bucket.count, 0)).toBe(3)
  })

  it('rechaza JSON corrupto, versión desconocida o cubos inválidos sin lanzar', () => {
    expect(decodeLiveHeartRateCapture(null)).toBeNull()
    expect(decodeLiveHeartRateCapture('no-json')).toBeNull()
    expect(decodeLiveHeartRateCapture(JSON.stringify({ v: 2, s: START_ISO, b: [] }))).toBeNull()
    expect(decodeLiveHeartRateCapture(JSON.stringify({ v: 1, s: 'x', b: [] }))).toBeNull()
    const parsed = decodeLiveHeartRateCapture(
      JSON.stringify({ v: 1, s: START_ISO, b: [[START_MS, 100, 1, 100], ['x', 1, 1, 1], [START_MS + 10_000, 0, 1, 0]] }),
    )
    expect(parsed?.buckets).toEqual([{ t: START_MS, sum: 100, count: 1, max: 100 }])
  })
})

describe('lectura/escritura segura', () => {
  it('solo carga la captura del entreno pedido', () => {
    const storage = memoryStorage()
    const capture = appendLiveSamplesToCapture(startLiveCapture(START_ISO), [
      { seq: 1, t: START_MS, bpm: 120 },
    ])
    expect(saveLiveHeartRateCapture(storage, capture)).toBe(true)
    expect(loadLiveHeartRateCapture(storage, START_ISO)).toEqual(capture)
    expect(loadLiveHeartRateCapture(storage, '2026-12-24T11:00:00.000Z')).toBeNull()
  })

  it('un storage que lanza no rompe la captura ni el entreno', () => {
    const broken: LiveHeartRateCaptureStorage = {
      getItem: vi.fn(() => {
        throw new Error('bloqueado')
      }),
      setItem: vi.fn(() => {
        throw new Error('cuota')
      }),
      removeItem: vi.fn(() => {
        throw new Error('bloqueado')
      }),
    }
    const capture = startLiveCapture(START_ISO)
    expect(loadLiveHeartRateCapture(broken, START_ISO)).toBeNull()
    expect(saveLiveHeartRateCapture(broken, capture)).toBe(false)
  })

  it('al guardar acota los cubos a la ventana de 12 h', () => {
    const storage = memoryStorage()
    const capture = {
      startedAt: START_ISO,
      buckets: [
        { t: START_MS, sum: 100, count: 1, max: 100 },
        { t: START_MS + 13 * 60 * 60 * 1000, sum: 110, count: 1, max: 110 },
      ],
      lastT: START_MS + 13 * 60 * 60 * 1000,
      lastSeq: 2,
      lastRawT: START_MS + 13 * 60 * 60 * 1000,
      maxRawT: START_MS + 13 * 60 * 60 * 1000,
    }
    expect(saveLiveHeartRateCapture(storage, capture)).toBe(true)
    const loaded = loadLiveHeartRateCapture(storage, START_ISO)!
    expect(loaded.buckets).toHaveLength(1)
    expect(loaded.lastT).toBe(START_MS)
    expect(loaded.lastSeq).toBe(2)
  })
})
