// CompositionChart: evolución grasa vs hueso vs músculo con ChartCard, stats, legend y range.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { XAxis, YAxis, CartesianGrid, Area, Legend } from 'recharts'
import { AnimatedAreaChart } from '@/components/charts/AnimatedCharts'
import { ChartCard } from '@/components/charts/ChartCard'
import { ChartTooltip } from '@/components/charts/ChartTooltip'
import { RangePills } from '@/components/charts/RangePills'
import { useStatsRange } from '@/components/charts/StatsRangeContext'
import { StatRow, type StatItem } from '@/components/charts/StatRow'
import { useThemeColors } from '@/hooks/useThemeColors'
import { useDataColors } from '@/hooks/useDataColors'
import { useSettings } from '@/hooks/useSettings'
import { axisTick } from '@/components/charts/chartStyle'
import { applyUnits, formatUnits } from '@/domain/settings'
import { inRange } from '@/domain/dates'
import { formatDayShort } from '@/lib/intl'
import type { AppLanguage } from '@/contracts/language'
import type { BodyCompPoint } from '@/domain/calculators/bodyComposition'

type Props = {
  points: BodyCompPoint[]
}

export const CompositionChart = ({ points }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const colors = useThemeColors()
  const dataColors = useDataColors()
  const { settings } = useSettings()
  const rangeCtx = useStatsRange()
  const { range } = rangeCtx
  const compColors = {
    grasa: dataColors.fat,
    hueso: dataColors.cardio,
    musculo: dataColors.legs,
  }

  const data = useMemo(() => {
    return points
      .filter((p) => inRange(p.date, range))
      .map((p) => ({
        date: formatDayShort(p.date, lang),
        grasa: Math.round(applyUnits(p.fatMassKg ?? 0, settings.units) * 10) / 10,
        hueso:
          p.boneMassKg == null
            ? null
            : Math.round(applyUnits(p.boneMassKg, settings.units) * 10) / 10,
        musculo:
          p.muscleMassKg == null
            ? null
            : Math.round(applyUnits(p.muscleMassKg, settings.units) * 10) / 10,
      }))
  }, [points, range, settings.units, lang])

  const hasMissingHeight = points.some(
    (p) => p.boneMassKg == null || p.muscleMassKg == null
  )

  const stats = useMemo((): StatItem[] => {
    const last = data.length > 0 ? data[data.length - 1] : null
    if (!last) return []
    const result: StatItem[] = [
      {
        value: last.grasa,
        label: t('stats.masaGrasa'),
        format: 'decimal' as const,
        suffix: ` ${formatUnits(settings.units)}`,
      },
    ]
    if (last.musculo != null) {
      result.push({
        value: last.musculo,
        label: t('stats.masaMuscular'),
        format: 'decimal' as const,
        suffix: ` ${formatUnits(settings.units)}`,
      })
    }
    if (last.hueso != null) {
      result.push({
        value: last.hueso,
        label: t('stats.masaHueso'),
        format: 'decimal' as const,
        suffix: ` ${formatUnits(settings.units)}`,
      })
    }
    return result
  }, [data, settings.units, t])

  if (data.length === 0) {
    return (
      <ChartCard title={t('stats.composicionCorporal')}>
        <p className="py-4 text-center text-sm text-muted">{t('stats.compSinDatos')}</p>
      </ChartCard>
    )
  }

  return (
    <ChartCard
      title={t('stats.composicionCorporal')}
      stats={<StatRow stats={stats} />}
      actions={rangeCtx.global ? undefined : <RangePills value={range} onChange={rangeCtx.setRange} />}
    >
      <AnimatedAreaChart data={data} height={220} label={t('stats.compAria')} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="fatGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={compColors.grasa} stopOpacity={0.3} />
            <stop offset="95%" stopColor={compColors.grasa} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="boneGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={compColors.hueso} stopOpacity={0.3} />
            <stop offset="95%" stopColor={compColors.hueso} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="muscleGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={compColors.musculo} stopOpacity={0.3} />
            <stop offset="95%" stopColor={compColors.musculo} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={colors.border} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="date" tick={axisTick(colors)} axisLine={false} tickLine={false} minTickGap={12} interval="preserveStartEnd" />
        <YAxis tick={axisTick(colors)} axisLine={false} tickLine={false} width={36} />
        <ChartTooltip colors={colors} formatter={(value, _name, props) => {
          const key = props?.dataKey as string
          const label = key === 'grasa' ? t('stats.masaGrasa') : key === 'hueso' ? t('stats.masaHueso') : t('stats.masaMuscular')
          return [`${value} ${formatUnits(settings.units)}`, label]
        }} />
        <Legend />
        <Area type="monotone" dataKey="grasa" stroke={compColors.grasa} strokeWidth={2} fill="url(#fatGradient)" dot={{ r: 3, fill: compColors.grasa, strokeWidth: 0 }} activeDot={{ r: 5, fill: compColors.grasa, strokeWidth: 0, style: { outline: 'none' } }} name={t('stats.masaGrasa')} />
        <Area type="monotone" dataKey="hueso" stroke={compColors.hueso} strokeWidth={2} fill="url(#boneGradient)" dot={{ r: 3, fill: compColors.hueso, strokeWidth: 0 }} activeDot={{ r: 5, fill: compColors.hueso, strokeWidth: 0, style: { outline: 'none' } }} name={t('stats.masaHueso')} />
        <Area type="monotone" dataKey="musculo" stroke={compColors.musculo} strokeWidth={2} fill="url(#muscleGradient)" dot={{ r: 3, fill: compColors.musculo, strokeWidth: 0 }} activeDot={{ r: 5, fill: compColors.musculo, strokeWidth: 0, style: { outline: 'none' } }} name={t('stats.masaMuscular')} />
      </AnimatedAreaChart>
      {hasMissingHeight && (
        <p className="mt-1 text-center text-[10px] text-muted">{t('stats.compFaltaAltura')}</p>
      )}
    </ChartCard>
  )
}
