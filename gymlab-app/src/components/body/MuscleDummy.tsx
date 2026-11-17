// Muñeco anatómico SVG para visualizar la fatiga por grupo muscular (frente/espalda).
//
// La geometría (18 músculos + partes inertes, 4 vistas) viene de MuscleMap de Melih
// Colpan, licencia MIT. Pesa ~92 KB, así que se importa en el primer render y se cachea:
// no entra al bundle inicial y no hace saltar el layout mientras llega.
//
// El color sigue siendo por GRUPO muscular (es lo que hoy tiene el dato). Cada grupo se
// reparte en sus regiones anatómicas: `pierna` pinta cuádriceps, isquios, gemelos y
// aductores juntos. Los músculos sin grupo propio (serrato, flexores de cadera, tibial)
// quedan en «sin datos» hasta que la auditoría del catálogo les dé ejercicios.
import { useEffect, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { FatigueLevel, MuscleGroup } from '@/domain/types'
import { INERT_PARTS, MUSCLE_SLUGS, groupOfSlug, type MuscleSlug } from '@/domain/muscleMap'
import { fatigueColorClass } from '@/domain/muscleFatigue'
import { FATIGUE_LABEL_KEYS } from './fatigueLabels'
import { MUSCLE_LABEL_KEYS } from './muscleLabels'

type BodyView = { vb: string; p: Record<string, readonly string[]> }
type BodyPaths = Record<'male' | 'female', Record<'front' | 'back', BodyView>>

let CACHE: BodyPaths | null = null
let PENDING: Promise<BodyPaths> | null = null

const useBodyPaths = () => {
  const [paths, setPaths] = useState<BodyPaths | null>(CACHE)
  useEffect(() => {
    if (CACHE) return
    let alive = true
    PENDING = PENDING ?? import('@/lib/body-paths').then((mod) => (CACHE = mod.default as BodyPaths))
    void PENDING.then((loaded) => {
      if (alive) setPaths(loaded)
    }).catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  return paths
}

const NO_DATA_FILL = 'fill-muted/10'
const SELECTED_FILL = 'fill-gold-bright/55'

const LEGEND: { key: FatigueLevel | 'noData'; dot: string }[] = [
  { key: 'fresh', dot: 'bg-muted/25 border-border' },
  { key: 'warm', dot: 'bg-gold/25 border-gold/60' },
  { key: 'fatigued', dot: 'bg-gold/40 border-gold' },
  { key: 'sore', dot: 'bg-danger/55 border-danger' },
  { key: 'noData', dot: 'bg-muted/10 border-border/60' },
]

type MuscleDummyProps = {
  fatigue: Partial<Record<MuscleGroup, FatigueLevel>>
  // Nivel por músculo: gana sobre `fatigue` y es lo que usa el mapa del cuerpo.
  slugLevels?: Partial<Record<MuscleSlug, FatigueLevel>>
  // Modo cobertura (F155.1): relleno dorado por intensidad 0..1, sin semántica de fatiga.
  heat?: Partial<Record<MuscleSlug, number>>
  view?: 'front' | 'back'
  body?: 'male' | 'female'
  selected?: MuscleGroup | null
  onSelect?: (mg: MuscleGroup) => void
  highlight?: MuscleGroup | null
  // Músculos concretos de un ejercicio: gana sobre `highlight` y permite mostrar
  // «cuádriceps + glúteo + aductor» en vez del grupo entero.
  highlightMuscles?: Partial<Record<MuscleSlug, number>>
  showLegend?: boolean
}

export const MuscleDummy = ({
  fatigue,
  slugLevels,
  heat,
  view = 'front',
  body = 'male',
  selected,
  onSelect,
  highlight,
  highlightMuscles,
  showLegend = true,
}: MuscleDummyProps) => {
  const { t } = useTranslation()
  const paths = useBodyPaths()
  const focus = highlight ?? selected
  const interactive = Boolean(onSelect)

  // Con pesos por músculo se marca exactamente lo que el ejercicio trabaja; sin ellos,
  // el grupo entero. Los tres huérfanos caen en su grupo para no quedar sin selección.
  const slugFocus = highlightMuscles ? new Set(Object.keys(highlightMuscles)) : null
  const hasSlugFocus = Boolean(slugFocus && slugFocus.size > 0)

  // Fatiga por músculo si viene; si no, la del grupo (ficha de ejercicio, sin datos).
  const fillOf = (slug: MuscleSlug): string => {
    const level = slugLevels ? slugLevels[slug] : fatigue[groupOfSlug(slug)]
    return level ? fatigueColorClass[level] : NO_DATA_FILL
  }

  // Cobertura planeada: el dorado crece con la intensidad normalizada; el 0 queda apagado.
  // Es una escala distinta de la fatiga, por eso la hoja dibuja su propia leyenda.
  const heatFill = (slug: MuscleSlug): { className: string; opacity?: number } => {
    const value = heat?.[slug]
    if (!value || value <= 0) return { className: NO_DATA_FILL }
    return { className: 'fill-gold', opacity: 0.25 + 0.65 * Math.min(1, value) }
  }

  const activate = (event: KeyboardEvent<SVGPathElement>, slug: MuscleSlug) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    if (event.key === ' ') event.preventDefault()
    onSelect?.(groupOfSlug(slug))
  }

  const group = paths && (paths[body] ?? paths.male)
  const current = group?.[view]

  return (
    <div className="w-full">
      {current ? (
        <svg
          viewBox={current.vb}
          role={interactive ? 'group' : 'img'}
          aria-label={t('cuerpo.mapaMuscular')}
          className="mx-auto block h-auto w-full max-w-[260px]"
        >
          {/* Silueta: cabeza, manos, pies y articulaciones. Nunca lleva color de fatiga. */}
          <g className="pointer-events-none fill-bg-elevated stroke-border/60" strokeWidth={1.2}>
            {INERT_PARTS.map((part) =>
              (current.p[part] ?? []).map((d, index) => <path key={`${part}-${index}`} d={d} />),
            )}
          </g>

          {MUSCLE_SLUGS.map((slug) => {
            const isFocus = hasSlugFocus ? slugFocus!.has(slug) : focus === groupOfSlug(slug)
            const dimmed = Boolean(hasSlugFocus || focus) && !isFocus
            const fill = heat ? heatFill(slug) : { className: fillOf(slug), opacity: undefined }
            return (current.p[slug] ?? []).map((d, index) => (
              <path
                key={`${slug}-${index}`}
                d={d}
                data-muscle={slug}
                // El hairline del color del fondo separa músculos vecinos; sin él el cuerpo
                // se lee como una mancha plana.
                strokeWidth={isFocus ? 6 : 2.5}
                className={[
                  'stroke-bg transition-[fill,opacity]',
                  isFocus ? `${SELECTED_FILL} stroke-gold-bright` : fill.className,
                  dimmed ? 'opacity-40' : '',
                  interactive ? 'cursor-pointer focus:outline-none focus:stroke-gold-bright' : '',
                ].join(' ')}
                style={!isFocus && fill.opacity !== undefined ? { fillOpacity: fill.opacity } : undefined}
                onClick={interactive ? () => onSelect?.(groupOfSlug(slug)) : undefined}
                onKeyDown={interactive ? (event) => activate(event, slug) : undefined}
                role={interactive ? 'button' : undefined}
                tabIndex={interactive ? 0 : undefined}
                aria-label={interactive ? t(MUSCLE_LABEL_KEYS[slug]) : undefined}
                aria-pressed={interactive ? isFocus : undefined}
              />
            ))
          })}
        </svg>
      ) : (
        // Reserva la altura mientras baja la geometría: el layout no salta al llegar.
        <div className="h-[220px]" aria-hidden="true" />
      )}

      {showLegend && (
        <ul className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1.5">
          {LEGEND.map((item) => (
            <li key={item.key} className="flex items-center gap-1.5 text-[9px] text-muted">
              <span className={`inline-block size-2.5 rounded-[3px] border ${item.dot}`} />
              {t(FATIGUE_LABEL_KEYS[item.key])}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
