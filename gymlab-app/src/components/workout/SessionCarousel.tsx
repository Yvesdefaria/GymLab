// Carrusel horizontal de la sesión activa: un slide por grupo (ejercicio suelto o superserie)
// con indicador y auto-avance al siguiente grupo incompleto. Reemplaza a SessionGroupList:
// el auto-avance pasa de scrollIntoView a scrollTo del contenedor (refs por slide).
// Todos los slides quedan montados (sin virtualización) y `touch-action` deja libres ambos
// ejes, para que el scroll vertical de la página siga funcionando desde dentro del carrusel.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SessionCarouselSlide } from '@/components/workout/SessionCarouselSlide'
import { SessionCarouselIndicator } from '@/components/workout/SessionCarouselIndicator'
import {
  clampGroupIndex,
  firstIncompleteGroupIndex,
  groupExercises,
  groupsCompletionSignature,
  nextAutoAdvance,
  uniqueGroupKeys,
} from '@/domain/sessionGroups'
import type { CompletionRow } from '@/domain/sessionGroups'
import type { ActiveExercise } from '@/store/activeWorkoutStore'
import type { Units } from '@/domain/settings'
import type { PRRecord, BodyWeightEntry } from '@/domain/types'
import type { SessionSuggestion } from '@/domain/sessionSuggestions'
import type { DayProposal } from '@/domain/workingProgression'

interface SessionCarouselProps {
  exercises: ActiveExercise[]
  prMap: Map<number, PRRecord>
  prByKey?: Map<string, PRRecord>
  showRpe: boolean
  showRir: boolean
  // Ajustes de sugerencia de carga leídos una sola vez en la página y repartidos a
  // cada bloque (F120/CAR-2).
  showLoadSuggestion: boolean
  units: Units
  categoryFor: (exerciseId: number) => string | undefined
  slugFor: (exerciseId: number) => string | undefined
  noteFor: (exerciseId: number) => string | undefined
  barKgFor?: (exerciseId: number) => number | null
  deloadActive?: boolean
  // Peso corporal de hoy, consultado una sola vez a nivel de página (tarea 91.2).
  bodyWeight?: BodyWeightEntry
  // Promedio de carga reciente por ejercicio (F97.4), leído una sola vez a nivel de página.
  loadAverages?: Map<number, number>
  // Sugerencia en vivo por ejercicio (F98.2): Map estable calculado una vez en la página.
  suggestions?: Map<number, SessionSuggestion>
  // Propuesta del día por ejercicio (F122): escalada | consolidando; ausente = silencio.
  dayProposals?: Record<number, DayProposal>
  onApplyEscalada?: (exerciseId: number, weightsKg: number[]) => void
  onSuggestionApply: (exerciseId: number, amountKg: number) => void
  onSuggestionWarmup: (exerciseId: number, warmupWeightKg: number) => void
  onCompleteExercise: (exerciseId: number) => void
  onSetCompleted: (exerciseId: number, setId: string, completed: boolean) => void
  onRemoveRequest: (exerciseId: number) => void
  onSetRemoveRequest: (exerciseId: number, setId: string) => void
}

// Auto-avance suave salvo con prefers-reduced-motion (misma regla que F34c).
const carouselBehavior = (): ScrollBehavior =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

// Mapa vacío estable: permite usar el carrusel sin PRs (tests y estados de carga).
const EMPTY_PR_BY_KEY = new Map<string, PRRecord>()

export const SessionCarousel = memo(({
  exercises,
  prMap,
  prByKey = EMPTY_PR_BY_KEY,
  showRpe,
  showRir,
  showLoadSuggestion,
  units,
  categoryFor,
  slugFor,
  noteFor,
  barKgFor,
  deloadActive,
  bodyWeight,
  loadAverages,
  suggestions,
  dayProposals,
  onApplyEscalada,
  onSuggestionApply,
  onSuggestionWarmup,
  onCompleteExercise,
  onSetCompleted,
  onRemoveRequest,
  onSetRemoveRequest,
}: SessionCarouselProps) => {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const slideRefs = useRef<(HTMLDivElement | null)[]>([])
  const scrollTimer = useRef<number | undefined>(undefined)
  // Estado del render anterior por key: completitud + huella del ocupante. El auto-avance
  // solo dispara en la transición incompleto → completo de un grupo con la MISMA huella
  // (F34c/R3-001); agregar un ejercicio al final no salta de slide.
  const completionRef = useRef<Map<string, CompletionRow>>(new Map())
  const groups = useMemo(() => groupExercises(exercises), [exercises])
  // Identidad única por grupo (R3-001): `group.key` colisiona con dos sueltos idénticos
  // consecutivos; se usa para la key de React y para el mapa de transiciones.
  const groupKeys = useMemo(() => uniqueGroupKeys(groups), [groups])
  const [activeIndex, setActiveIndex] = useState(() => firstIncompleteGroupIndex(groups))
  const groupCount = groups.length
  // Identidad estable de cada slide para el registro de refs (no vence el memo del Slide).
  const registerSlide = useCallback((index: number, el: HTMLDivElement | null) => {
    slideRefs.current[index] = el
  }, [])

  // Centra un slide en el carrusel. El contenedor es `relative`, así que offsetLeft se mide
  // contra él; el snap mandatory termina de ajustar cualquier diferencia a la posición exacta.
  const scrollToIndex = (index: number, behavior: ScrollBehavior) => {
    const container = containerRef.current
    const slide = slideRefs.current[index]
    if (!container || !slide) return
    container.scrollTo({
      left: slide.offsetLeft - (container.clientWidth - slide.clientWidth) / 2,
      behavior,
    })
  }

  // Arranque en el primer grupo incompleto (o el primero si no hay ninguno). useLayoutEffect
  // para que el salto inicial no se vea como un parpadeo desde el slide 0.
  useLayoutEffect(() => {
    const target = firstIncompleteGroupIndex(groups)
    setActiveIndex(target)
    scrollToIndex(target, 'auto')
    // Solo al montar: las mutaciones de grupos se atienden en los efectos de abajo.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la posición inicial se congela al montar
  }, [])

  // Firma por contenido (F120/CAR-1): string estable mientras no cambie ni la composición
  // de grupos ni su completitud; el efecto de auto-avance se firma con esto en vez de con
  // `groups` por identidad (que cambia en cada tecla y lo hacía re-correr).
  const completionSignature = useMemo(
    () => groupsCompletionSignature(groups, groupKeys),
    [groups, groupKeys]
  )

  // Auto-avance (F34c): un grupo que pasa a completo desliza el carrusel al siguiente grupo
  // incompleto; si no queda ninguno después, no se mueve. La decisión (transición por
  // huella idéntica en la key — el renombre por borrado/colisión no confunde —, un avance
  // por pase) vive en `nextAutoAdvance` (pura y con tests propios — 113a); el efecto solo
  // persiste el mapa y hace el scroll.
  useEffect(() => {
    const { target, current } = nextAutoAdvance(completionRef.current, groups, groupKeys)
    if (target !== null) scrollToIndex(target, carouselBehavior())
    completionRef.current = current
    // La firma resume groups/groupKeys; el cuerpo usa el render vigente.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps reales = contenido de groups
  }, [completionSignature])

  // Mutaciones: si quitar un ejercicio/serie vacía un grupo, el índice activo puede quedar
  // fuera de rango; se reposiciona al grupo válido más cercano (siguiente; si no, anterior).
  useEffect(() => {
    if (activeIndex < groupCount) return
    const target = clampGroupIndex(activeIndex, groupCount)
    setActiveIndex(target)
    scrollToIndex(target, 'auto')
  }, [activeIndex, groupCount])

  // El contador sigue al slide EN REPOSO: el índice se recalcula cuando el scroll se detiene
  // (fin del snap), nunca a mitad de swipe.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onScroll = () => {
      window.clearTimeout(scrollTimer.current)
      scrollTimer.current = window.setTimeout(() => {
        const center = container.scrollLeft + container.clientWidth / 2
        let best = 0
        let bestDistance = Number.POSITIVE_INFINITY
        // Refs mutables: el handler lee los slides vigentes en cada evento; teclear una
        // serie no cambia la cantidad de slides, así que no hay que re-enganchar nada.
        slideRefs.current.forEach((slide, index) => {
          if (!slide) return
          const distance = Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - center)
          if (distance < bestDistance) {
            bestDistance = distance
            best = index
          }
        })
        setActiveIndex(best)
      }, 90)
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      container.removeEventListener('scroll', onScroll)
      window.clearTimeout(scrollTimer.current)
    }
  }, [])

  return (
    <section className="space-y-1">
      <SessionCarouselIndicator groups={groups} activeIndex={activeIndex} />
      <div
        ref={containerRef}
        role="region"
        aria-label={t('session.carruselAria')}
        // pan-x pan-y (no el touch-pan-x de HScroll): el eje vertical queda libre para el
        // scroll de la página desde dentro del carrusel; pinch-zoom no se degrada.
        style={{ touchAction: 'pan-x pan-y pinch-zoom' }}
        className="scrollbar-hidden relative -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4"
      >
        {groups.map((group, index) => (
          <SessionCarouselSlide
            key={groupKeys[index]}
            group={group}
            index={index}
            groupCount={groupCount}
            registerSlide={registerSlide}
            prMap={prMap}
            prByKey={prByKey}
            showRpe={showRpe}
            showRir={showRir}
            showLoadSuggestion={showLoadSuggestion}
            units={units}
            categoryFor={categoryFor}
            slugFor={slugFor}
            noteFor={noteFor}
            barKgFor={barKgFor}
            deloadActive={deloadActive}
            bodyWeight={bodyWeight}
            loadAverages={loadAverages}
            suggestions={suggestions}
            dayProposals={dayProposals}
            onApplyEscalada={onApplyEscalada}
            onSuggestionApply={onSuggestionApply}
            onSuggestionWarmup={onSuggestionWarmup}
            onCompleteExercise={onCompleteExercise}
            onSetCompleted={onSetCompleted}
            onRemoveRequest={onRemoveRequest}
            onSetRemoveRequest={onSetRemoveRequest}
          />
        ))}
      </div>
    </section>
  )
})
