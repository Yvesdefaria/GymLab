// VolumeByMuscleChart: barras horizontales de volumen por grupo muscular con ChartCard y drill-down.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bar, XAxis, YAxis, Cell, LabelList } from 'recharts'
import { AnimatedBarChart } from '@/components/charts/AnimatedCharts'
import { ChartCard } from '@/components/charts/ChartCard'
import { ChartTooltip } from '@/components/charts/ChartTooltip'
import { StatRow, type StatItem } from '@/components/charts/StatRow'
import { DrillDownPanel, type DrillDownData } from '@/components/charts/DrillDownPanel'
import { useThemeColors } from '@/hooks/useThemeColors'
import { useDataColors } from '@/hooks/useDataColors'
import { muscleColor } from '@/components/charts/muscleColors'
import { axisTick, mobileBarGap } from '@/components/charts/chartStyle'
import { CHART_HEIGHTS, Y_AXIS_WIDTH } from '@/domain/chartTokens'
import { formatVolume } from '@/domain/volume'
import { localizeMuscleGroup } from '@/i18n/catalog/labels'
import type { MuscleVolume } from '@/domain/trainingStats'
import type { AppLanguage } from '@/contracts/language'

type Props = {
  data: MuscleVolume[]
}

export const VolumeByMuscleChart = ({ data }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const colors = useThemeColors()
  const dataColors = useDataColors()
  const [drillDown, setDrillDown] = useState<DrillDownData | null>(null)

  const stats = useMemo((): StatItem[] => {
    const total = data.reduce((s, d) => s + d.volume, 0)
    const topMuscle = data.length > 0 ? data.reduce((a, b) => (a.volume > b.volume ? a : b)) : null
    return [
      { value: total, label: t('stats.total'), format: 'volume' },
      { value: topMuscle?.volume ?? 0, label: topMuscle ? localizeMuscleGroup(topMuscle.muscle, lang) : '—', format: 'volume' },
      { value: data.length, label: t('stats.grupos') },
    ]
  }, [data, lang, t])

  if (data.length === 0) {
    return (
      <ChartCard title={t('stats.volumenMuscular')} help="volumenMuscular">
        <p className="py-4 text-center text-sm text-muted">{t('stats.volumenMuscularSinDatos')}</p>
      </ChartCard>
    )
  }

  const handleBarClick = (muscleData: Record<string, unknown>) => {
    const total = data.reduce((s, d) => s + d.volume, 0)
    const vol = Number(muscleData.volume)
    const pct = total > 0 ? Math.round((vol / total) * 100) : 0
    setDrillDown({
      title: localizeMuscleGroup(String(muscleData.muscle), lang),
      subtitle: t('stats.detalleMusculo'),
      metrics: [
        { label: t('stats.volumen'), value: formatVolume(vol) },
        { label: t('stats.porcentaje'), value: `${pct}%` },
      ],
    })
  }

  return (
    <ChartCard
      title={t('stats.volumenMuscular')}
      meta={t('stats.historyAll')}
      help="volumenMuscular"
      stats={<StatRow stats={stats} />}
    >
      <div className="stats-show-y stats-show-labels stats-hide-x">
        <AnimatedBarChart
          data={data}
          height={Math.min(data.length * 44, CHART_HEIGHTS.bar)}
          label={t('stats.volumenMuscularAria')}
          layout="vertical"
          margin={{ left: 0, right: 44, top: 4, bottom: 4 }}
          keepYAxis
          {...mobileBarGap}
        >
          <XAxis type="number" tick={axisTick(colors)} axisLine={false} tickLine={false} />
          <YAxis
            type="category"
            dataKey="muscle"
            tick={{ fill: colors.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={Y_AXIS_WIDTH}
            tickFormatter={(m: string) => localizeMuscleGroup(m, lang)}
          />
          {/* F104.1: sin fondo de cursor gris; el énfasis va en el borde colors.fg de la barra activa
              (claro en tema noche, oscuro en día: contrasta contra el fondo, no contra la barra). */}
          <ChartTooltip
            colors={colors}
            cursor={false}
            formatter={(value) => [formatVolume(Number(value)), t('stats.volumenTooltip')]}
          />
          <Bar dataKey="volume" radius={[0, 8, 8, 0]} maxBarSize={26} activeBar={{ stroke: colors.fg, strokeWidth: 2.5 }} onClick={(d) => handleBarClick(d as unknown as Record<string, unknown>)} cursor="pointer">
            {data.map((d) => (
              <Cell key={d.muscle} fill={muscleColor(d.muscle, dataColors)} />
            ))}
            <LabelList
              dataKey="volume"
              position="right"
              offset={8}
              formatter={(v) => formatVolume(Number(v))}
              style={{ fill: colors.fg, fontSize: 11, fontWeight: 500 }}
            />
          </Bar>
        </AnimatedBarChart>
      </div>

      <DrillDownPanel data={drillDown} onClose={() => setDrillDown(null)} />
    </ChartCard>
  )
}
