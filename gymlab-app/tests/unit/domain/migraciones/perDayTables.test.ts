// Propósito: Una fila por día (C4) — gana la más reciente.
// Cubre: F148.5
// F148.5 (c): una fila por día (C4) — gana la más reciente.
import { describe, expect, it } from 'vitest'
import { dedupeByLocalDate, PER_DAY_DEDUPE_ON_MIGRATION, PER_DAY_TABLES } from '@/domain/perDayTables'

describe('dedupeByLocalDate', () => {
  it('conserva por día la de updatedAt más reciente', () => {
    const { kept, dropped } = dedupeByLocalDate([
      { id: 1, localDate: '2026-12-01', updatedAt: '2026-12-01T08:00:00.000Z' },
      { id: 2, localDate: '2026-12-01', updatedAt: '2026-12-01T20:00:00.000Z' },
      { id: 3, localDate: '2026-12-02', updatedAt: '2026-12-02T08:00:00.000Z' },
    ])
    expect(kept.map((r) => r.id).sort()).toEqual([2, 3])
    expect(dropped.map((r) => r.id)).toEqual([1])
  })

  it('sin updatedAt desempata por createdAt y después por id', () => {
    expect(
      dedupeByLocalDate([
        { id: 5, localDate: 'd', createdAt: '2026-01-02' },
        { id: 9, localDate: 'd', createdAt: '2026-01-01' },
      ]).kept.map((r) => r.id),
    ).toEqual([5])
    expect(
      dedupeByLocalDate([
        { id: 5, localDate: 'd' },
        { id: 9, localDate: 'd' },
      ]).kept.map((r) => r.id),
    ).toEqual([9])
  })

  it('sin duplicados no descarta nada y conserva el orden', () => {
    const rows = [
      { id: 1, localDate: 'a' },
      { id: 2, localDate: 'b' },
    ]
    expect(dedupeByLocalDate(rows)).toEqual({ kept: rows, dropped: [] })
  })

  it('las tablas de una fila por día incluyen pasos; la migración deduplica las otras tres', () => {
    expect([...PER_DAY_TABLES].sort()).toEqual(['bodyMeasurements', 'bodyWeight', 'dailySteps', 'skinfolds'])
    expect([...PER_DAY_DEDUPE_ON_MIGRATION].sort()).toEqual(['bodyMeasurements', 'bodyWeight', 'skinfolds'])
  })

  it('las filas sin localDate nunca se agrupan ni se descartan', () => {
    const rows = [{ id: 1 }, { id: 2 }, { id: 3, localDate: 'd' }]
    expect(dedupeByLocalDate(rows)).toEqual({ kept: rows, dropped: [] })
  })
})
