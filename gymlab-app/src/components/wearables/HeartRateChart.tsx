// Gráfico liviano de pulso en SVG (sin Recharts): curva con altura resaltada o
// puntos sueltos cuando el reloj midió pocas veces. Colores por tokens del tema
// y resumen textual accesible.
import { useTranslation } from 'react-i18next'
import type { AppLanguage } from '@/contracts/language'
import type { WearableCurveKind, WearableHeartRatePoint } from '@/domain/wearables'
import { formatDate, formatNumber } from '@/lib/intl'

const WIDTH = 358
const HEIGHT = 136
const LEFT = 36
const RIGHT = 350
const TOP = 12
const BOTTOM = 100

type Props = {
  points: readonly WearableHeartRatePoint[]
  curveKind: WearableCurveKind
  avgBpm: number
  maxBpm: number
  sampleCount: number
  durationMin?: number | null
  showSparseHint?: boolean
}

export const HeartRateChart = ({
  points,
  curveKind,
  avgBpm,
  maxBpm,
  sampleCount,
  durationMin = null,
  showSparseHint = false,
}: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  if (points.length === 0) return null

  const times = points.map((point) => point.t)
  const bpms = points.map((point) => point.bpm)
  const firstT = Math.min(...times)
  const lastT = Math.max(...times)
  const minBpm = Math.min(...bpms)
  const maxData = Math.max(...bpms)
  const domainMin = Math.max(30, Math.floor((minBpm - 8) / 10) * 10)
  let domainMax = Math.ceil((maxData + 8) / 10) * 10
  if (domainMax <= domainMin) domainMax = domainMin + 20
  const mid = Math.round((domainMin + domainMax) / 2)

  const xOf = (t: number): number => {
    if (lastT <= firstT) return (LEFT + RIGHT) / 2
    const ratio = (t - firstT) / (lastT - firstT)
    return LEFT + Math.min(1, Math.max(0, ratio)) * (RIGHT - LEFT)
  }
  const yOf = (bpm: number): number =>
    BOTTOM - ((bpm - domainMin) / (domainMax - domainMin)) * (BOTTOM - TOP)

  const coords = points.map((point) => ({
    x: xOf(point.t),
    y: yOf(point.bpm),
    bpm: point.bpm,
  }))
  // F161 T8b: en pulso en vivo un hueco > 2 min corta la curva en segmentos;
  // el hueco nunca se une con una línea.
  const segments: { x: number; y: number; bpm: number }[][] = []
  let currentSegment: { x: number; y: number; bpm: number }[] = []
  coords.forEach((point, index) => {
    if (index > 0 && points[index]?.breakBefore) {
      if (currentSegment.length > 0) segments.push(currentSegment)
      currentSegment = []
    }
    currentSegment.push(point)
  })
  if (currentSegment.length > 0) segments.push(currentSegment)
  const pathOf = (segment: { x: number; y: number; bpm: number }[]): string =>
    segment
      .map(
        (point, index) =>
          `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
      )
      .join(' ')
  const highlight = coords.reduce((best, point) =>
    point.bpm > best.bpm ? point : best,
  )
  const ticks = [domainMin, mid, domainMax]
  const avgText = formatNumber(avgBpm, lang)
  const maxText = formatNumber(maxBpm, lang)
  const samplesText = t('wearables.sampleCount', { count: sampleCount })
  const ariaLabel =
    curveKind === 'curve'
      ? t('wearables.pulseChartAria', { avg: avgText, max: maxText })
      : t('wearables.pulseChartSparseAria', { avg: avgText, max: maxText, samples: samplesText })
  const minutes =
    durationMin != null
      ? Math.max(0, Math.round(durationMin))
      : Math.max(1, Math.round((lastT - firstT) / 60_000))
  const firstLabel = formatDate(new Date(firstT), lang, { hour: '2-digit', minute: '2-digit' })
  const lastLabel = formatDate(new Date(lastT), lang, { hour: '2-digit', minute: '2-digit' })
  const highlightOnLeft = highlight.x > RIGHT - 44

  return (
    <div>
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="block h-auto w-full"
      >
        {ticks.map((value) => {
          const y = yOf(value)
          return (
            <g key={value}>
              <line
                x1={LEFT}
                x2={RIGHT}
                y1={y}
                y2={y}
                stroke="var(--color-border)"
                strokeWidth="0.7"
              />
              <text x="0" y={y + 4} fontSize="11" fill="var(--color-muted)">
                {formatNumber(value, lang)}
              </text>
            </g>
          )
        })}
        {curveKind === 'curve' ? (
          <>
            {segments.map((segment, index) => (
              <path
                key={index}
                d={pathOf(segment)}
                fill="none"
                stroke="var(--color-cta)"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            <circle cx={highlight.x} cy={highlight.y} r="4" fill="var(--color-accent-soft)" />
            <text
              x={highlightOnLeft ? highlight.x - 7 : highlight.x + 7}
              y={Math.max(12, highlight.y - 7)}
              textAnchor={highlightOnLeft ? 'end' : 'start'}
              fontSize="11"
              fill="var(--color-accent-soft)"
            >
              {maxText}
            </text>
          </>
        ) : (
          coords.map((point, index) => (
            <circle
              key={index}
              data-dot="true"
              cx={point.x}
              cy={point.y}
              r="4"
              fill="var(--color-cta)"
            />
          ))
        )}
        <text x={LEFT} y={HEIGHT - 4} fontSize="11" fill="var(--color-muted)">
          {firstLabel}
        </text>
        {points.length > 1 && (
          <text
            x={RIGHT}
            y={HEIGHT - 4}
            textAnchor="end"
            fontSize="11"
            fill="var(--color-muted)"
          >
            {lastLabel}
          </text>
        )}
      </svg>
      {curveKind === 'sparse' && showSparseHint && (
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          {t('wearables.sparseHint', {
            count: sampleCount,
            min: formatNumber(minutes, lang),
          })}
        </p>
      )}
    </div>
  )
}
