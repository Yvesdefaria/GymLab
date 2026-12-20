// Propósito: calendar estima minutos de sesión, progreso del programa y el heatmap anual por ventana móvil.
// Cubre: F66/F67
import { describe, expect, it } from 'vitest'
import { buildYearHeatmap, estimateWorkoutMinutes, programProgressPct } from '@/domain/calendar'
import { weekdayOf } from '@/domain/dates'
import type { ActiveProgram } from '@/domain/types'

const makeProgram = (overrides: Partial<ActiveProgram> = {}): ActiveProgram => ({
  id: 1,
  routineId: 1,
  startDate: '2026-08-11',
  weekdays: [1, 3, 5],
  createdAt: '2026-08-11T00:00:00.000Z',
  ...overrides,
})

describe('estimateWorkoutMinutes', () => {
  it('estima series × (45s + descanso) + 1 min por serie', () => {
    // 1 ejercicio: 4 series × (45s + 90s) = 540s = 9 min, + 4 = 13
    expect(estimateWorkoutMinutes([{ targetSets: 4, restSec: 90 }])).toBe(13)
  })

  it('suma varios ejercicios', () => {
    // 4×(45+90)=540 + 3×(45+60)=315 → 855s = 14.25 → 14 min, + 7 series = 21
    expect(estimateWorkoutMinutes([
      { targetSets: 4, restSec: 90 },
      { targetSets: 3, restSec: 60 },
    ])).toBe(21)
  })

  it('permite override de segundos por serie', () => {
    // 2 series × (30 + 60) = 180s = 3 min, + 2 = 5
    expect(estimateWorkoutMinutes([{ targetSets: 2, restSec: 60 }], 30)).toBe(5)
  })

  it('nunca baja de 1 minuto', () => {
    expect(estimateWorkoutMinutes([])).toBe(1)
  })
})

describe('programProgressPct (F136.6 ventana móvil de 28 días)', () => {
  it('solo cuenta los últimos 28 días: 4 de 12 = 33 %', () => {
    const pct = programProgressPct(
      ['2026-10-07', '2026-10-12', '2026-10-21', '2026-10-26'],
      makeProgram(),
      3,
      28,
      '2026-11-03',
    )
    expect(pct).toBe(33)
  })

  it('ignora entrenos fuera de la ventana (no se congela en las primeras 8 semanas)', () => {
    const pct = programProgressPct(
      ['2026-08-12', '2026-08-17', '2026-08-19', '2026-10-07', '2026-10-12', '2026-10-21', '2026-10-26'],
      makeProgram(),
      3,
      28,
      '2026-11-03',
    )
    expect(pct).toBe(33)
  })

  it('respeta el inicio del programa si cae dentro de la ventana', () => {
    const pct = programProgressPct(
      ['2026-10-26'],
      makeProgram({ startDate: '2026-10-26' }),
      3,
      28,
      '2026-11-03',
    )
    // 26/10, 28/10, 30/10 y 2/11 = 4 planificados; 1 hecho = 25 %
    expect(pct).toBe(25)
  })

  it('redondea 12,5 → 13', () => {
    // Lunes y miércoles en la ventana: 8 planificados; 1 hecho = 12,5 %
    const pct = programProgressPct(
      ['2026-10-07'],
      makeProgram({ weekdays: [1, 3] }),
      2,
      28,
      '2026-11-03',
    )
    expect(pct).toBe(13)
  })

  it('devuelve 0 sin días planificados', () => {
    expect(programProgressPct(['2026-11-02'], makeProgram({ weekdays: [] }), 3, 28, '2026-11-03')).toBe(0)
    expect(programProgressPct(['2026-11-02'], makeProgram(), 0, 28, '2026-11-03')).toBe(0)
  })

  it('devuelve 0 si el programa empieza después de hoy', () => {
    expect(
      programProgressPct([], makeProgram({ startDate: '2026-12-01' }), 3, 28, '2026-11-03'),
    ).toBe(0)
  })

  it('una ventana de 7 días cuenta solo la última semana', () => {
    // 28/10, 30/10 y 2/11 son los planificados de la ventana 28-10 … 3-11
    expect(
      programProgressPct(
        ['2026-10-28', '2026-10-30', '2026-11-02'],
        makeProgram(),
        3,
        7,
        '2026-11-03',
      ),
    ).toBe(100)
  })
})

// Workout mínimo para el heatmap: localDate + duración en minutos.
const makeWorkout = (
  localDate: string,
  minutes: number,
  overrides: Partial<{ finishedAt: string | null; startedAt: string }> = {},
) => ({
  localDate,
  startedAt: `${localDate}T10:00:00.000Z`,
  finishedAt: minutes > 0 ? `${localDate}T${String(10 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00.000Z` : null,
  ...overrides,
})

describe('buildYearHeatmap (F155.5)', () => {
  const TODAY = '2026-11-18'

  it('arma 53 semanas alineadas al lunes que cubren los últimos 365 días', () => {
    const data = buildYearHeatmap([], TODAY)
    const flat = data.weeks.flat()
    expect(data.weeks).toHaveLength(53)
    expect(flat).toHaveLength(371)
    for (const week of data.weeks) {
      expect(week).toHaveLength(7)
      expect(weekdayOf(week[0]!.date)).toBe(1)
      expect(weekdayOf(week[6]!.date)).toBe(0)
    }
    // La ventana arranca 364 días antes de hoy y termina hoy.
    expect(flat[2]!.date).toBe('2025-11-19')
    expect(flat.filter((d) => !d.future).at(-1)!.date).toBe(TODAY)
    expect(flat.filter((d) => d.future)).toHaveLength(4)
    expect(data.activeDays).toBe(0)
    expect(data.totalMinutes).toBe(0)
    expect(data.thresholds).toBeNull()
  })

  it('suma minutos de varias sesiones del mismo día', () => {
    const data = buildYearHeatmap(
      [makeWorkout('2026-11-10', 40), makeWorkout('2026-11-10', 20)],
      TODAY,
    )
    const day = data.weeks.flat().find((d) => d.date === '2026-11-10')!
    expect(day.minutes).toBe(60)
    expect(data.activeDays).toBe(1)
    expect(data.totalMinutes).toBe(60)
  })

  it('reparte los días activos en 4 niveles por cuartiles', () => {
    const data = buildYearHeatmap(
      [
        makeWorkout('2026-11-01', 10),
        makeWorkout('2026-11-02', 20),
        makeWorkout('2026-11-03', 30),
        makeWorkout('2026-11-04', 40),
      ],
      TODAY,
    )
    expect(data.thresholds).toEqual({ q25: 10, q50: 20, q75: 30 })
    const levelOf = (date: string) => data.weeks.flat().find((d) => d.date === date)!.level
    expect([levelOf('2026-11-01'), levelOf('2026-11-02'), levelOf('2026-11-03'), levelOf('2026-11-04')]).toEqual([1, 2, 3, 4])
  })

  it('con menos de 4 días activos no calcula cuartiles y deja todos en nivel 2', () => {
    const data = buildYearHeatmap(
      [makeWorkout('2026-11-01', 10), makeWorkout('2026-11-02', 90)],
      TODAY,
    )
    expect(data.thresholds).toBeNull()
    const levels = data.weeks.flat().filter((d) => d.minutes > 0).map((d) => d.level)
    expect(levels).toEqual([2, 2])
  })

  it('los empates caen en el nivel inferior', () => {
    const data = buildYearHeatmap(
      [
        makeWorkout('2026-11-01', 30),
        makeWorkout('2026-11-02', 30),
        makeWorkout('2026-11-03', 30),
        makeWorkout('2026-11-04', 30),
        makeWorkout('2026-11-05', 40),
      ],
      TODAY,
    )
    const byDate = new Map(data.weeks.flat().map((d) => [d.date, d.level]))
    expect(byDate.get('2026-11-01')).toBe(1)
    expect(byDate.get('2026-11-05')).toBe(4)
  })

  it('ignora sesiones en curso y usa finishedAt si falta localDate', () => {
    const data = buildYearHeatmap(
      [
        { localDate: '2026-11-06', startedAt: '2026-11-06T10:00:00.000Z', finishedAt: null },
        { startedAt: '2026-11-07T10:00:00', finishedAt: '2026-11-07T11:00:00' },
      ],
      TODAY,
    )
    const byDate = new Map(data.weeks.flat().map((d) => [d.date, d.minutes]))
    expect(byDate.get('2026-11-06')).toBe(0)
    expect(byDate.get('2026-11-07')).toBe(60)
    expect(data.activeDays).toBe(1)
  })

  it('los días futuros no suman y quedan marcados', () => {
    const data = buildYearHeatmap([makeWorkout('2026-11-19', 50)], TODAY)
    const future = data.weeks.flat().find((d) => d.date === '2026-11-19')!
    expect(future.future).toBe(true)
    expect(future.minutes).toBe(0)
    expect(future.level).toBe(0)
    expect(data.activeDays).toBe(0)
  })
})
