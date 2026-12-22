// @vitest-environment jsdom
// Propósito: los encabezados de los días del calendario mensual no repiten la key de React
// en inglés («M T W T F S S»): ni avisos de keys duplicadas ni letras perdidas.
// Cubre: e2e-saneamiento L2 (MonthCalendar.tsx) · Ejecutar: npx vitest run tests/unit/pantallas/calendario/monthCalendarWeekdayKeys.test.tsx
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { applyLanguage } from '@/i18n'
import { MonthCalendar } from '@/components/calendar/MonthCalendar'
import { DEFAULT_SETTINGS } from '@/domain/settings'

vi.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({ settings: DEFAULT_SETTINGS, loaded: true, update: vi.fn() }),
}))

afterEach(async () => {
  cleanup()
  await applyLanguage('es')
})

describe('MonthCalendar · encabezados de días', () => {
  it.each(['en', 'es'])('en %s muestra 7 letras sin keys duplicadas', async (lang) => {
    await applyLanguage(lang as 'en' | 'es')
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <MemoryRouter>
        <MonthCalendar
          trained={new Set()}
          volumeByDate={new Map()}
          availableMonths={[]}
          program={null}
          routineDaysCount={0}
        />
      </MemoryRouter>,
    )
    const week = screen.getByTestId('cal-week')
    expect(week.children).toHaveLength(7)
    const duplicateKeyWarnings = errors.mock.calls.filter((args) =>
      String(args[0]).includes('same key'),
    )
    errors.mockRestore()
    expect(duplicateKeyWarnings).toEqual([])
  })
})
