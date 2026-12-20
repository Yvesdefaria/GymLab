// F155.5 — heatmap anual del calendario: 53 semanas × 7 días, intensidad por minutos.
// Presentacional: recibe el grid ya calculado por el dominio y solo pinta/selecciona.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AppLanguage } from '@/contracts/language'
import type { HeatmapDay, HeatmapLevel, YearHeatmap as YearHeatmapData } from '@/domain/calendar'
import { formatDate } from '@/lib/intl'

// Rampa de oro del tema: 4 niveles relativos (cuartiles del dominio), sin colores nuevos.
const LEVEL_BG: Record<HeatmapLevel, string> = {
  0: 'color-mix(in srgb, var(--color-bg-elevated) 55%, transparent)',
  1: 'color-mix(in srgb, var(--color-gold) 18%, transparent)',
  2: 'color-mix(in srgb, var(--color-gold) 38%, transparent)',
  3: 'color-mix(in srgb, var(--color-gold) 62%, transparent)',
  4: 'var(--color-gold)',
}

const LEGEND_LEVELS: HeatmapLevel[] = [1, 2, 3, 4]

const dayLabel = (date: string, lang: AppLanguage): string =>
  formatDate(`${date}T12:00:00`, lang, { day: 'numeric', month: 'long' })

const cellLabel = (date: string, lang: AppLanguage): string =>
  formatDate(`${date}T12:00:00`, lang, { day: 'numeric', month: 'long', year: 'numeric' })

const shortMonth = (date: string, lang: AppLanguage): string =>
  formatDate(`${date}T12:00:00`, lang, { month: 'short' })

export const YearHeatmap = ({ data }: { data: YearHeatmapData }) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const [selected, setSelected] = useState<HeatmapDay | null>(null)

  // Etiqueta de mes en la primera columna de cada mes (como el patrón GitHub).
  const monthLabels = useMemo(
    () =>
      data.weeks.map((week, index) => {
        const month = week[0]!.date.slice(0, 7)
        const prev = data.weeks[index - 1]?.[0]?.date.slice(0, 7)
        return month !== prev ? shortMonth(week[0]!.date, lang) : ''
      }),
    [data.weeks, lang],
  )

  const hours = Math.round(data.totalMinutes / 60)
  const line = selected
    ? `${dayLabel(selected.date, lang)} · ${
        selected.minutes > 0
          ? `${t('calendario.heatmapMinutos', { min: selected.minutes })} · ${t('calendario.heatmapNivel', { n: selected.level })}`
          : t('calendario.descanso')
      }`
    : t('calendario.heatmapSinSeleccion')

  return (
    <section data-testid="year-heatmap" className="border-b border-border/40 pb-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="kicker">{t('calendario.anio')}</h2>
        <span className="text-[9px] text-muted">
          {t('calendario.heatmapResumen', { count: data.activeDays })}
        </span>
      </div>

      <div className="scrollbar-hidden relative mt-2 overflow-x-auto">
        <div className="min-w-max">
          <div className="flex gap-[3px]" aria-hidden>
            {monthLabels.map((label, index) => (
              <span
                key={`${data.weeks[index]![0]!.date}-${label}`}
                className="w-[10px] whitespace-nowrap text-[8px] text-muted"
              >
                {label}
              </span>
            ))}
          </div>
          <div
            role="grid"
            aria-label={t('calendario.heatmapAria', { dias: data.activeDays, horas: hours })}
            className="mt-[2px] flex gap-[3px]"
          >
            {data.weeks.map((week) => (
              <div key={week[0]!.date} className="flex flex-col gap-[3px]">
                {week.map((day) => (
                  <div
                    key={day.date}
                    role="gridcell"
                    data-date={day.date}
                    aria-label={`${cellLabel(day.date, lang)} · ${
                      day.minutes > 0
                        ? t('calendario.heatmapMinutos', { min: day.minutes })
                        : t('calendario.descanso')
                    }`}
                    aria-selected={selected?.date === day.date}
                    onClick={day.future ? undefined : () => setSelected(day)}
                    className={`size-[10px] rounded-[2px] ${
                      day.future ? 'opacity-0' : 'cursor-pointer'
                    } ${selected?.date === day.date ? 'ring-1 ring-gold-bright' : ''}`}
                    style={{ background: day.future ? 'transparent' : LEVEL_BG[day.level] }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-1.5 text-[9px] text-muted">
        <span>{t('calendario.heatmapMenos')}</span>
        {LEGEND_LEVELS.map((level) => (
          <span
            key={level}
            className="size-[10px] rounded-[2px]"
            style={{ background: LEVEL_BG[level] }}
          />
        ))}
        <span>{t('calendario.heatmapMas')}</span>
        <span className="ml-auto text-gold">{t('calendario.heatmapArrastra')}</span>
      </div>

      <p className="mt-1.5 text-[9.5px] text-muted" aria-live="polite">
        {line}
      </p>
    </section>
  )
}
