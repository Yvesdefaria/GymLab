// Propósito: normalizar una vez las horas que entran del servidor a UTC con Z conservando los microsegundos significativos; la igualdad y el orden canónicos coinciden con el valor numérico (prueba de propiedades) y las comparaciones que deciden usan compareSyncTimestamps / igualdad por instante (per-day, origen remoto, filas del cable).
// Cubre: F150 U7 T4b (L9, S6, C7, diseño §3.4, §4.4) · Ejecutar: npx vitest run tests/unit/domain/sincronizacion/syncTimestampNormalize.test.ts
import { describe, expect, it } from 'vitest'
import {
  compareSyncTimestamps,
  normalizeSyncPullRow,
  normalizeSyncTimestamp,
  parseSyncTimestampMicros,
  syncTimestampsEqual,
} from '@/domain/syncPull'
import { isNewerPerDayRow } from '@/domain/perDayTables'
import { isRemoteOriginated } from '@/data/achievements/originStore'

const mulberry = (seed: number) => {
  let a = seed * 2654435761
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pad = (value: number, width: number): string => String(value).padStart(width, '0')

// Construye una hora ISO con microsegundos, dígitos fraccionarios variables y zona ±HH:MM.
const spell = (micros: number, fracDigits: number, offsetMinutes: number): string => {
  const shifted = micros + offsetMinutes * 60 * 1_000_000
  const wholeSec = Math.floor(shifted / 1_000_000)
  const frac = shifted - wholeSec * 1_000_000
  const date = new Date(wholeSec * 1000)
  const base = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}T${pad(date.getUTCHours(), 2)}:${pad(date.getUTCMinutes(), 2)}:${pad(date.getUTCSeconds(), 2)}`
  const fraction = frac === 0 ? '' : `.${pad(frac, 6).slice(0, Math.max(1, Math.min(9, fracDigits)))}`
  if (offsetMinutes === 0) return `${base}${fraction}Z`
  const sign = offsetMinutes < 0 ? '-' : '+'
  const abs = Math.abs(offsetMinutes)
  return `${base}${fraction}${sign}${pad(Math.floor(abs / 60), 2)}:${pad(abs % 60, 2)}`
}

describe('F150 U7 T4b · normalización de horas del servidor', () => {
  it('propiedad: normalizar conserva el instante, es UTC con Z y el orden/igualdad de texto coincide con el numérico', () => {
    const rnd = mulberry(150)
    const base = Date.UTC(2026, 0, 1)
    const samples: Array<{ raw: string; micros: number; canon: string }> = []
    for (let i = 0; i < 160; i += 1) {
      const micros = base * 1000 + Math.floor(rnd() * 2 * 365 * 86_400_000_000)
      const digits = 1 + Math.floor(rnd() * 8)
      const offset = (Math.floor(rnd() * 121) - 60) * 15
      const kept = digits >= 6 ? micros : micros - (micros % 10 ** (6 - digits))
      const raw = spell(micros, digits, offset)
      expect(parseSyncTimestampMicros(raw), raw).toBe(kept)
      const canon = normalizeSyncTimestamp(raw)
      expect(canon.endsWith('Z'), `${raw} -> ${canon}`).toBe(true)
      expect(canon.includes('+'), canon).toBe(false)
      expect(canon).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3,6}Z$/)
      expect(parseSyncTimestampMicros(canon), `${raw} -> ${canon}`).toBe(kept)
      // Normalizar dos veces no cambia nada.
      expect(normalizeSyncTimestamp(canon)).toBe(canon)
      samples.push({ raw, micros: kept, canon })
    }
    // La misma hora escrita de tres formas distintas da exactamente el mismo texto.
    const same = base * 1000 + 123_456
    expect(normalizeSyncTimestamp(spell(same, 6, 0)))
      .toBe(normalizeSyncTimestamp(spell(same, 6, 180)))
    expect(normalizeSyncTimestamp('2026-01-01T00:00:00.000Z'))
      .toBe(normalizeSyncTimestamp('2026-01-01T00:00:00+00:00'))
    for (let i = 0; i < samples.length; i += 1) {
      for (let j = i + 1; j < samples.length; j += 1) {
        const a = samples[i]
        const b = samples[j]
        const numeric = a.micros === b.micros ? 0 : a.micros < b.micros ? -1 : 1
        expect(Math.sign(compareSyncTimestamps(a.raw, b.raw)), `${a.raw} vs ${b.raw}`).toBe(numeric)
        expect(syncTimestampsEqual(a.raw, b.raw)).toBe(numeric === 0)
        if (numeric === 0) {
          expect(a.canon).toBe(b.canon)
        } else {
          // Con el texto canónico, el orden lexicográfico es el orden temporal.
          expect(a.canon < b.canon).toBe(numeric < 0)
        }
      }
    }
  })

  it('normaliza las horas del sobre y de la fila al entrar por el cable', () => {
    const raw = {
      table_name: 'workouts',
      record_key: 'w1',
      uid: 'w1',
      data: { uid: 'w1', updatedAt: '2027-01-01T12:35:56.255088+00:00', startedAt: '2025-01-01T08:00:00.000Z' },
      deleted: false,
      deleted_at: null,
      client_updated_at: '2027-01-01T12:35:56.255088+00:00',
      server_updated_at: '2027-01-01T12:35:56.255088+00:00',
      revision: 4,
    }
    const ok = normalizeSyncPullRow(raw)
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.row.clientUpdatedAt).toBe('2027-01-01T12:35:56.255088Z')
      expect(ok.row.serverUpdatedAt).toBe('2027-01-01T12:35:56.255088Z')
      expect(ok.row.data.updatedAt).toBe('2027-01-01T12:35:56.255088Z')
      expect(ok.row.data.startedAt).toBe('2025-01-01T08:00:00.000Z')
    }
    const deleted = normalizeSyncPullRow({
      ...raw,
      deleted: true,
      client_updated_at: '2026-10-04T08:00:00+00:00',
      deleted_at: '2026-10-04T08:00:00+00:00',
    })
    expect(deleted.ok).toBe(true)
    if (deleted.ok) {
      expect(deleted.row.clientUpdatedAt).toBe('2026-10-04T08:00:00.000Z')
      expect(deleted.row.deletedAt).toBe('2026-10-04T08:00:00.000Z')
    }
  })

  it('las comparaciones que deciden usan el instante, no el texto', () => {
    // Desempate por día: con microsegundos, el texto '+00:00' ordena al revés que el instante.
    expect(
      isNewerPerDayRow(
        { updatedAt: '2026-12-01T10:00:00.500001+00:00', id: 1 },
        { updatedAt: '2026-12-01T10:00:00.500Z', id: 2 },
      ),
    ).toBe(true)
    // Empate real de instante con distinta escritura: decide createdAt (también por instante).
    expect(
      isNewerPerDayRow(
        { updatedAt: '2026-12-01T10:00:00.500Z', createdAt: '2026-12-01T09:00:01+00:00', id: 1 },
        { updatedAt: '2026-12-01T10:00:00.500000+00:00', createdAt: '2026-12-01T09:00:00.999Z', id: 9 },
      ),
    ).toBe(true)
    // Marca de origen remoto: la misma hora con otra escritura sigue siendo remota.
    const origins = new Map([['workouts:w1', '2027-01-01T12:35:56.255088Z']])
    expect(
      isRemoteOriginated(origins, 'workouts', 'w1', '2027-01-01T12:35:56.255088+00:00'),
    ).toBe(true)
    expect(
      isRemoteOriginated(origins, 'workouts', 'w1', '2027-01-01T12:35:56.255089+00:00'),
    ).toBe(false)
    expect(compareSyncTimestamps('2027-01-01T12:35:56.255088Z', '2027-01-01T12:35:56.255087+00:00')).toBe(1)
  })
})
