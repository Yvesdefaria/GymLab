// Barras redondeadas del volumen semanal total — reemplaza el área plana, valor visible encima de cada barra.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { XAxis, YAxis, CartesianGrid, Bar, Cell, LabelList } from 'recharts'
import { AnimatedBarChart } from '@/components/charts/AnimatedCharts'
import { ChartTooltip } from '@/components/charts/ChartTooltip'
import { useThemeColors } from '@/hooks/useThemeColors'
import { useSettings } from '@/hooks/useSettings'
import { axisTick } from '@/components/charts/chartStyle'
import { applyUnits, formatUnits } from '@/domain/settings'
import { formatVolume } from '@/domain/volume'
import { buildWeeklyVolumeSeries } from '@/domain/trainingStats'
import type { VolumeByWorkout } from '@/domain/volume'
import { formatDayShort } from '@/lib/intl'
import type { AppLanguage } from '@/contracts/language'
import type { Workout } from '@/domain/types'

type VolumeChartProps = {
  workouts: Workout[]
  volumes: VolumeByWorkout
}

export const VolumeChart = ({ workouts, volumes }: VolumeChartProps) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const colors = useThemeColors()
  const { settings } = useSettings()

  const data = useMemo(() => {
    return buildWeeklyVolumeSeries(workouts, volumes).map((p) => ({
      week: formatDayShort(p.week, lang),
      volume: p.volume,
    }))
  }, [workouts, volumes, lang])

  if (workouts.length === 0) {
    return (
      <p className="py-4 text-center text-sm text-muted">{t('perfil.volumenSinDatos')}</p>
    )
  }

  // Direct labeling: label visible solo si hay ≤6 barras (suficiente espacio entre ellas).
  const showLabels = data.length <= 6

  return (
    <AnimatedBarChart
      data={data}
      height={240}
      label={t('perfil.volumenChartLabel')}
      barCategoryGap="22%"
      margin={{ top: showLabels ? 28 : 8, right: 4, left: 0, bottom: 0 }}
    >
      <CartesianGrid stroke={colors.border} strokeDasharray="3 3" vertical={false} />
      <XAxis
        dataKey="week"
        tick={axisTick(colors)}
        axisLine={false}
        tickLine={false}
        minTickGap={12}
        interval="preserveStartEnd"
      />
      <YAxis
        tick={axisTick(colors)}
        axisLine={false}
        tickLine={false}
        width={36}
        tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
      />
      {/* F104.1: sin fondo de cursor gris; el énfasis va en el borde colors.fg de la barra activa
          (claro en tema noche, oscuro en día: contrasta contra el fondo, no contra la barra). */}
      <ChartTooltip
        colors={colors}
        cursor={false}
        formatter={(value) => [
          `${Math.round(applyUnits(Number(value), settings.units)).toLocaleString()} ${formatUnits(settings.units)}`,
          t('perfil.volumenSeries'),
        ]}
      />
      <Bar dataKey="volume" radius={[6, 6, 0, 0]} maxBarSize={40} activeBar={{ stroke: colors.fg, strokeWidth: 2.5 }}>
        {data.map((_, i) => (
          <Cell key={i} fill={i === data.length - 1 ? colors.cta : colors.gold} />
        ))}
        {showLabels && (
          <LabelList
            dataKey="volume"
            position="top"
            offset={6}
            formatter={(v) => formatVolume(Number(v))}
            style={{ fill: colors.fg, fontSize: 11, fontWeight: 500 }}
          />
        )}
      </Bar>
    </AnimatedBarChart>
  )
}
