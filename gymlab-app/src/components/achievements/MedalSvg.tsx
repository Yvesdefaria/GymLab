// Chapa-medalla en SVG puro: placa con bisel, tope, cinta de tela y emblema
// sólido. Sin imágenes ni emoji. Los ids de gradientes se derivan de useId
// para que varias chapas convivan en la misma pantalla sin pisarse.
import { useId } from 'react'
import type { AchievementTier } from '@/domain/achievements'
import {
  LOCKED_METAL,
  MEDAL_METALS,
  SHAPE_BOTTOM,
  SHAPE_PATHS,
  SHAPE_TOP,
  type MedalShape,
  type MetalPalette,
  type RibbonPalette,
} from './medalPalette'
import { MEDAL_EMBLEMS } from './medalEmblems'

interface MedalSvgProps {
  tier: AchievementTier
  shape: MedalShape
  emblem: string
  locked: boolean
  ribbon: RibbonPalette
  height: number
}

const VIEW = { w: 150, h: 164 }
const CENTER = { x: 75, y: 62 }

const scaled = (s: number) =>
  `translate(${CENTER.x},${CENTER.y}) scale(${s}) translate(${-CENTER.x},${-CENTER.y})`

const Strap = ({
  id,
  b,
  ribbon,
  mirror,
}: {
  id: string
  b: number
  ribbon: RibbonPalette
  mirror: boolean
}) => {
  const y0 = b - 6
  const y1 = b + 30
  const d = mirror
    ? `M98 ${y0} H78 L85 ${y1} L94 ${y1 - 8} L103 ${y1} Z`
    : `M52 ${y0} H72 L65 ${y1} L56 ${y1 - 8} L47 ${y1} Z`
  const clip = `${id}c${mirror ? 'r' : 'l'}`
  const detail = (
    <>
      <path d={`M50 ${y0 + 15} Q60 ${y0 + 18} 72 ${y0 + 14}`} stroke="#000" strokeOpacity=".13" strokeWidth="2.4" fill="none" />
      <path d={`M48 ${y0 + 27} Q57 ${y0 + 30} 69 ${y0 + 26}`} stroke="#000" strokeOpacity=".1" strokeWidth="2" fill="none" />
      <path d={`M63 ${y0} L56.6 ${y1}`} stroke={ribbon.stripe} strokeOpacity=".5" strokeWidth="3.4" />
      <path d={`M54.6 ${y0 + 1.5} L47.6 ${y1 - 2}`} stroke="#fff" strokeOpacity=".16" strokeWidth=".8" strokeDasharray="2 1.7" />
      <path d={`M69.4 ${y0 + 1.5} L63.6 ${y1 - 2}`} stroke="#fff" strokeOpacity=".12" strokeWidth=".8" strokeDasharray="2 1.7" />
    </>
  )
  return (
    <g>
      <clipPath id={clip}>
        <path d={d} />
      </clipPath>
      <path d={d} fill={`url(#${id}rb)`} />
      <g clipPath={`url(#${clip})`}>
        <g transform={mirror ? 'translate(150,0) scale(-1,1)' : undefined}>
          <path d={d} fill={`url(#${id}rbs)`} />
          {detail}
        </g>
      </g>
      <path d={d} fill="none" stroke={ribbon.dark} strokeOpacity=".7" strokeWidth=".9" />
    </g>
  )
}

const Defs = ({ id, m, ribbon, shapePath }: { id: string; m: MetalPalette; ribbon: RibbonPalette; shapePath: string }) => (
  <defs>
    <linearGradient id={`${id}f`} x1="0" y1="0" x2=".3" y2="1">
      <stop offset="0" stopColor={m.l} />
      <stop offset=".2" stopColor={m.m} />
      <stop offset=".48" stopColor={m.d} />
      <stop offset=".72" stopColor={m.m} />
      <stop offset="1" stopColor={m.l} />
    </linearGradient>
    <linearGradient id={`${id}bv`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#ffffff" stopOpacity=".55" />
      <stop offset=".35" stopColor="#ffffff" stopOpacity="0" />
      <stop offset="1" stopColor="#000000" stopOpacity=".55" />
    </linearGradient>
    <linearGradient id={`${id}b2`} x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor={m.d} />
      <stop offset=".18" stopColor={m.hi} />
      <stop offset=".5" stopColor={m.m} />
      <stop offset=".82" stopColor={m.hi} />
      <stop offset="1" stopColor={m.d} />
    </linearGradient>
    <radialGradient id={`${id}p`} cx=".4" cy=".1" r="1">
      <stop offset="0" stopColor={m.f1} />
      <stop offset=".58" stopColor={m.f1} />
      <stop offset="1" stopColor={m.f2} />
    </radialGradient>
    <radialGradient id={`${id}pan`} cx=".4" cy=".3" r=".85">
      <stop offset="0" stopColor="#000000" stopOpacity=".3" />
      <stop offset=".68" stopColor="#000000" stopOpacity=".14" />
      <stop offset="1" stopColor="#ffffff" stopOpacity=".05" />
    </radialGradient>
    <linearGradient id={`${id}gl`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#ffffff" stopOpacity=".16" />
      <stop offset=".32" stopColor="#ffffff" stopOpacity="0" />
    </linearGradient>
    <linearGradient id={`${id}em`} x1="0" y1="0" x2=".25" y2="1">
      <stop offset="0" stopColor="#ffffff" />
      <stop offset=".55" stopColor="#eef3f8" />
      <stop offset="1" stopColor="#c3ccd6" />
    </linearGradient>
    <linearGradient id={`${id}rb`} x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor={ribbon.dark} />
      <stop offset=".12" stopColor={ribbon.base} />
      <stop offset=".3" stopColor={ribbon.light} stopOpacity=".55" />
      <stop offset=".46" stopColor={ribbon.base} />
      <stop offset=".62" stopColor={ribbon.dark} />
      <stop offset=".82" stopColor="#ffffff" stopOpacity=".22" />
      <stop offset="1" stopColor={ribbon.dark} />
    </linearGradient>
    <linearGradient id={`${id}rbs`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#000000" stopOpacity=".5" />
      <stop offset=".28" stopColor="#000000" stopOpacity="0" />
      <stop offset=".78" stopColor="#000000" stopOpacity="0" />
      <stop offset="1" stopColor="#000000" stopOpacity=".4" />
    </linearGradient>
    <pattern id={`${id}gr`} width="9" height="9" patternUnits="userSpaceOnUse">
      <path d="M1 2 h3 M6 7 h2" stroke="#ffffff" strokeOpacity=".05" strokeWidth=".5" />
      <circle cx="6" cy="3" r=".55" fill="#000000" fillOpacity=".22" />
      <circle cx="3" cy="7" r=".45" fill="#ffffff" fillOpacity=".07" />
    </pattern>
    <clipPath id={`${id}panclip`}>
      <circle cx="75" cy="63" r="33" />
    </clipPath>
    <clipPath id={`${id}c`}>
      <path d={shapePath} transform={scaled(0.82)} />
    </clipPath>
  </defs>
)

export const MedalSvg = ({ tier, shape, emblem, locked, ribbon, height }: MedalSvgProps) => {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const m = locked ? LOCKED_METAL : MEDAL_METALS[tier]
  const p0 = SHAPE_PATHS[shape]
  const top = SHAPE_TOP[shape]
  const bottom = SHAPE_BOTTOM[shape]
  const emblemColor = locked ? '#4a4f55' : '#f5f8fc'
  const rays = Array.from({ length: 16 }, (_, i) => {
    const a = (i * 22.5 * Math.PI) / 180
    return `M${(75 + 12 * Math.cos(a)).toFixed(1)} ${(63 + 12 * Math.sin(a)).toFixed(1)} L${(
      75 +
      31 * Math.cos(a)
    ).toFixed(1)} ${(63 + 31 * Math.sin(a)).toFixed(1)}`
  }).join(' ')
  const width = height * (VIEW.w / VIEW.h)

  return (
    <svg
      viewBox={`0 -12 ${VIEW.w} ${VIEW.h}`}
      width={width}
      height={height}
      aria-hidden
      style={{ display: 'block', filter: 'drop-shadow(0 4px 6px rgba(0,0,0,.5))', overflow: 'visible' }}
    >
      <Defs id={id} m={m} ribbon={ribbon} shapePath={p0} />
      <Strap id={id} b={bottom} ribbon={ribbon} mirror={false} />
      <Strap id={id} b={bottom} ribbon={ribbon} mirror />
      <path d={p0} fill={`url(#${id}f)`} />
      <path d={p0} fill={`url(#${id}bv)`} opacity=".72" />
      <path d={p0} fill="none" stroke={m.hi} strokeOpacity=".5" strokeWidth=".8" />
      <path d={p0} transform={scaled(0.94)} fill="#0a0b0d" />
      <path
        d={p0}
        transform={scaled(0.82)}
        fill={`url(#${id}p)`}
        stroke={m.hi}
        strokeOpacity=".42"
        strokeWidth=".9"
      />
      <path d={p0} transform={scaled(0.82)} fill={`url(#${id}gl)`} clipPath={`url(#${id}c)`} />
      <path d={p0} transform={scaled(0.82)} fill={`url(#${id}gr)`} clipPath={`url(#${id}c)`} />
      <path d={p0} transform={scaled(0.77)} fill="none" stroke="#fff" strokeOpacity=".1" strokeWidth=".9" />
      <path d={p0} transform={scaled(0.875)} fill="none" stroke="#fff" strokeOpacity=".06" strokeWidth=".7" />

      <circle cx="75" cy="63" r="33" fill={`url(#${id}pan)`} />
      <circle cx="75" cy="63" r="33" fill="none" stroke="#000" strokeOpacity=".3" strokeWidth="1.2" />
      <g clipPath={`url(#${id}panclip)`} stroke="#ffffff" strokeOpacity=".035" strokeWidth=".7">
        <path d={rays} />
      </g>

      <g fill="none" stroke={m.hi} strokeOpacity=".3" strokeWidth="1.3">
        <path d="M38 26 l9 9 M112 26 l-9 9 M42 92 l8 -8 M108 92 l-8 -8" />
      </g>

      <path d={`M56 ${top - 6} H94 L98 ${top + 9} H52 Z`} fill={`url(#${id}f)`} stroke="rgba(0,0,0,.8)" strokeWidth=".9" />
      <path d={`M62 ${top - 3} H88 V${top + 3} H62 Z`} fill={m.l} stroke="rgba(0,0,0,.45)" strokeWidth=".5" />
      <path
        d={`M66 ${top - 1} v3 M70 ${top - 1} v3 M80 ${top - 1} v3 M84 ${top - 1} v3`}
        stroke="rgba(0,0,0,.45)"
        strokeWidth=".8"
      />
      <circle cx="62" cy={top + 6} r="1.7" fill={m.d} stroke={m.hi} strokeWidth=".5" />
      <circle cx="88" cy={top + 6} r="1.7" fill={m.d} stroke={m.hi} strokeWidth=".5" />

      <g
        transform="translate(47,36) scale(2.33)"
        fill={emblemColor}
        stroke="#0b0c0e"
        strokeWidth=".6"
        strokeLinejoin="round"
        dangerouslySetInnerHTML={{ __html: MEDAL_EMBLEMS[emblem] ?? MEDAL_EMBLEMS.Flame }}
      />

      <path d={`M58 ${bottom - 13} H92 L89 ${bottom - 2} H61 Z`} fill={`url(#${id}f)`} stroke="rgba(0,0,0,.85)" strokeWidth=".9" />
      <path d={`M60 ${bottom - 11.6} H90 V${bottom - 8.8} H60 Z`} fill={`url(#${id}b2)`} opacity=".65" />
      <path d={`M65 ${bottom - 7} H85`} stroke="rgba(0,0,0,.55)" strokeWidth="1" />
      <circle cx="63" cy={bottom - 5} r="1.7" fill={m.d} stroke={m.hi} strokeWidth=".5" />
      <circle cx="87" cy={bottom - 5} r="1.7" fill={m.d} stroke={m.hi} strokeWidth=".5" />
    </svg>
  )
}
