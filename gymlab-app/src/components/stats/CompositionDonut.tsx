// CompositionDonut: composición corporal desglosada en grasa, hueso, músculo y resto.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Pie, Cell } from 'recharts'
import { AnimatedDonut } from '@/components/charts/AnimatedCharts'
import { ChartCard } from '@/components/charts/ChartCard'
import { ChartTooltip } from '@/components/charts/ChartTooltip'
import { StatRow, type StatItem } from '@/components/charts/StatRow'
import { useThemeColors } from '@/hooks/useThemeColors'
import { useDataColors } from '@/hooks/useDataColors'
import { useSettings } from '@/hooks/useSettings'
import { CHART_HEIGHTS } from '@/domain/chartTokens'
import { applyUnits, formatUnits } from '@/domain/settings'
import type { BodyCompPoint } from '@/domain/calculators/bodyComposition'

type Props = {
  point: BodyCompPoint
}

export const CompositionDonut = ({ point }: Props) => {
  const { t } = useTranslation()
  const colors = useThemeColors()
  const dataColors = useDataColors()
  const { settings } = useSettings()
  const compColors = [dataColors.fat, dataColors.cardio, dataColors.legs, dataColors.rest]

  const fatMass = Math.round(applyUnits(point.fatMassKg ?? 0, settings.units) * 10) / 10
  const boneMass = Math.round(applyUnits(point.boneMassKg ?? 0, settings.units) * 10) / 10
  const muscleMass = Math.round(applyUnits(point.muscleMassKg ?? 0, settings.units) * 10) / 10
  const total = Math.round(applyUnits((point.fatMassKg ?? 0) + (point.boneMassKg ?? 0) + (point.muscleMassKg ?? 0), settings.units) * 10) / 10
  const otherMass = Math.max(0, Math.round((total - fatMass - boneMass - muscleMass) * 10) / 10)
  const bodyFatPct = point.bodyFatPct ?? 0

  const data = useMemo(() => [
    { name: t('stats.masaGrasa'), value: fatMass },
    { name: t('stats.masaHueso'), value: boneMass },
    { name: t('stats.masaMuscular'), value: muscleMass },
    { name: t('stats.masaResto'), value: otherMass },
  ], [fatMass, boneMass, muscleMass, otherMass, t])

  const stats = useMemo((): StatItem[] => [
    { value: bodyFatPct, label: t('stats.pctGrasa'), format: 'decimal' as const, suffix: ' %' },
    { value: muscleMass, label: t('stats.masaMuscular'), format: 'decimal' as const, suffix: ` ${formatUnits(settings.units)}` },
  ], [bodyFatPct, muscleMass, settings.units, t])

  if (point.boneMassKg == null || point.muscleMassKg == null) {
    return (
      <ChartCard
        title={t('stats.composicionCorporal')}
        stats={
          <StatRow
            stats={[
              {
                value: bodyFatPct,
                label: t('stats.pctGrasa'),
                format: 'decimal' as const,
                suffix: ' %',
              },
            ]}
          />
        }
      >
        <p className="py-4 text-center text-sm text-muted">{t('stats.compFaltaAltura')}</p>
      </ChartCard>
    )
  }

  return (
    <ChartCard
      title={t('stats.composicionCorporal')}
      stats={<StatRow stats={stats} />}
    >
      <div
        className="stats-donut relative"
        role="img"
        aria-label={t('stats.compAriaDetalle', { grasa: fatMass, hueso: boneMass, musculo: muscleMass })}
      >
        <AnimatedDonut width="100%" height={CHART_HEIGHTS.donut}>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={54} outerRadius={80} paddingAngle={1.5} stroke="none">
            {data.map((_, i) => (
              <Cell key={i} fill={compColors[i]} />
            ))}
          </Pie>
          <ChartTooltip
            colors={colors}
            formatter={(value) => [`${value} ${formatUnits(settings.units)}`]}
          />
        </AnimatedDonut>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-[0.65rem] uppercase tracking-wide text-muted">{t('stats.pctGrasa')}</p>
          <p className="font-display text-lg font-semibold text-fg">{bodyFatPct.toFixed(1)}%</p>
        </div>
      </div>

      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center gap-2 text-muted">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: compColors[i] }} aria-hidden />
            <span className="truncate">{d.name}</span>
            <span className="ml-auto tabular-nums text-fg">{d.value}</span>
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}
