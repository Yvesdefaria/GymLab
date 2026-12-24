// Propósito: La noche que cruza el fin del horario de verano se guarda con la fecha local del despertar y conserva los minutos reales de sueño.
// Cubre: Fase 161 T7b (S4, S6) · Ejecutar: npx vitest run tests/unit/domain/wearables/wearablesDst.test.ts (se salta si la zona del equipo no tiene DST)
import { describe, expect, it } from 'vitest'
import { selectSleepByNight } from '@/domain/wearables'

const hasDst =
  new Date('2026-10-24T12:00:00Z').getTimezoneOffset() === -60 &&
  new Date('2026-10-25T12:00:00Z').getTimezoneOffset() === 0

describe.runIf(hasDst)('noche del cambio de hora 2026-10-25 (UTC+1 -> UTC+0)', () => {
  it('la noche que cruza el DST usa la fecha local del despertar y minutos reales', () => {
    const start = Date.parse('2026-10-24T23:00:00+01:00')
    const end = Date.parse('2026-10-25T07:00:00+00:00')
    const [night] = selectSleepByNight([
      {
        id: '1',
        startMs: start,
        endMs: end,
        asleepMinutes: (end - start) / 60000,
        source: 'com.a',
      },
    ])
    expect(night).toMatchObject({ localDate: '2026-10-25', asleepMinutes: 540 })
  })
})
