// Página catálogo «Ejercicios» (/ejercicios): lista virtualizada ordenada alfabéticamente,
// índice de letra grande al hacer scroll y rail A–Z para saltar de sección.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Search, Star, Plus } from 'lucide-react'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { animate } from 'animejs'
import { AppHeader } from '@/components/layout/AppHeader'
import { BackLink } from '@/components/ui/BackLink'
import { EmptyState } from '@/components/ui/EmptyState'
import { UndoToast } from '@/components/ui/UndoToast'
import { ExerciseFilterBar } from '@/components/exercises/ExerciseFilterBar'
import { EquipmentFilter } from '@/components/equipment/EquipmentFilter'
import { AlphaRail } from '@/components/exercises/AlphaRail'
import { RoutineDestinationSheet } from '@/components/routines/RoutineDestinationSheet'
import { useCatalogAdd } from '@/hooks/useCatalogAdd'
import { useEquipmentStore } from '@/store/equipmentStore'
import { useExerciseFavorites } from '@/hooks/useExerciseFavorites'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { urlEnum, urlFlag, urlText, useUrlState } from '@/hooks/useUrlState'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import { MUSCLE_GROUPS, CATEGORY_OPTIONS, muscleZonesOfGroup } from '@/domain/catalog'
import {
  useExerciseCatalog,
  filterExercises,
} from '@/hooks/useExerciseCatalog'
import type { ExerciseCatalogFilters } from '@/hooks/useExerciseCatalog'
import { localizeExercise } from '@/i18n/catalog/exercises'
import { localizeMuscleGroup, localizeEquipmentList, localizeCategory } from '@/i18n/catalog/labels'
import { alphabetRowKeyAt, shouldShowStickyIndex, sortAndGroupExercises } from '@/domain/exerciseIndex'
import type { ExerciseSection } from '@/domain/exerciseIndex'
import { prefersReducedMotion } from '@/lib/animations'
import type { Exercise } from '@/domain/types'
import type { AppLanguage } from '@/contracts/language'

const ROW_HEIGHT = 64
const HEADER_HEIGHT = 44
const ROW_GAP = 0
// Altura de la cabecera de sección sticky (la misma del título de sección en la lista).
const STICKY_BAR_H = 48

// Fila memoizada del catálogo: enlace a la ficha y botón de favorito (evita re-renders).
const ExerciseRow = memo(
  ({
    exercise,
    isFavorite,
    onToggle,
    onAdd,
  }: {
    exercise: Exercise
    isFavorite: boolean
    onToggle: (id: number) => void
    onAdd: (exercise: Exercise) => void
  }) => {
    const { t, i18n } = useTranslation()
    const lang = i18n.language as AppLanguage
    const ex = localizeExercise(exercise, lang)
    return (
      <div className="flex h-full w-full items-center gap-1.5 border-b border-border/40">
        <button
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            void onToggle(exercise.id)
          }}
          aria-label={isFavorite ? t('ejercicios.quitarFavorito') : t('ejercicios.anadirFavorito')}
          aria-pressed={isFavorite}
          className={`relative flex size-11 shrink-0 items-center justify-center rounded-full transition-colors ${
            isFavorite ? 'text-gold-bright' : 'text-muted hover:text-gold'
          }`}
        >
          <Star className="size-[18px]" fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
        <Link
          to={`/ejercicios/${exercise.slug}`}
          className="flex min-w-0 flex-1 flex-col justify-center py-2 text-left"
        >
          <span className="block truncate text-sm font-medium text-fg">{ex.name}</span>
          <span className="mt-0.5 block truncate text-[10.5px] text-muted">
            {localizeMuscleGroup(exercise.muscleGroup, lang)} · {localizeEquipmentList(exercise.equipment, lang)} · {localizeCategory(exercise.category ?? 'strength', lang)}
          </span>
        </Link>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onAdd(exercise)
          }}
          aria-label={t('workout.agregarEjercicio', { nombre: ex.name })}
          className="flex size-11 shrink-0 items-center justify-center rounded-lg text-gold transition-colors hover:bg-cta/10"
        >
          <Plus className="size-5" aria-hidden />
        </button>
      </div>
    )
  },
)
ExerciseRow.displayName = 'ExerciseRow'

// Fila virtualizada: cabecera de sección (letra + conteo) o ejercicio.
type Row = { type: 'header'; key: string; section: ExerciseSection; offset: number } | { type: 'exercise'; key: string; exercise: Exercise; offset: number }

// Filtros del catálogo en la URL (F134/T3): sobreviven a entrar a una ficha y volver.
const ALL_ZONES = MUSCLE_GROUPS.flatMap((group) => muscleZonesOfGroup(group))
const CATALOG_URL = {
  q: urlText('q'),
  muscle: urlEnum('musculo', MUSCLE_GROUPS, null),
  zone: urlEnum('zona', ALL_ZONES, null),
  category: urlEnum('categoria', CATEGORY_OPTIONS, null),
  onlyFavorites: urlFlag('fav'),
  onlyCommon: urlFlag('comunes'),
}

// Catálogo: búsqueda (con debounce), filtros, favoritos y lista alfabética por inicial.
export const EjerciciosPage = () => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const [url, setUrl] = useUrlState(CATALOG_URL)
  // El equipamiento lo gobierna «Mi equipamiento» (preferencia persistida), no la URL.
  const filters = useMemo<ExerciseCatalogFilters>(
    () => ({
      search: url.q,
      muscle: url.muscle,
      zone: url.zone,
      category: url.category,
      equipmentQuery: null,
      onlyFavorites: url.onlyFavorites,
      onlyCommon: url.onlyCommon,
    }),
    [url]
  )
  const search = url.q
  const setSearch = (value: string) => setUrl({ q: value })
  const debouncedSearch = useDebouncedValue(search, 150)
  const { exercises } = useExerciseCatalog()
  // «Mi equipamiento» es una preferencia persistida: limita el catálogo a lo que el usuario
  // declaró tener. Vacío = sin filtro, así el catálogo nunca aparece vacío por no configurarlo.
  const availableEquipment = useEquipmentStore((s) => s.selected)
  const { favorites, toggle } = useExerciseFavorites()
  const { add: addToCatalog, pending, chooseDay, closeSheet } = useCatalogAdd()

  // Lista con los nombres ya localizados para que la búsqueda coincida en el idioma activo.
  const localizedExercises = useMemo(
    () => exercises.map((ex) => localizeExercise(ex, lang)),
    [exercises, lang],
  )

  const setFiltersPatch = useCallback(
    (patch: Partial<ExerciseCatalogFilters>) => {
      const next: Partial<typeof url> = {}
      if (patch.search !== undefined) next.q = patch.search
      if (patch.muscle !== undefined) next.muscle = patch.muscle
      if (patch.zone !== undefined) next.zone = patch.zone
      if (patch.category !== undefined) next.category = patch.category
      if (patch.onlyFavorites !== undefined) next.onlyFavorites = patch.onlyFavorites
      if (patch.onlyCommon !== undefined) next.onlyCommon = patch.onlyCommon
      setUrl(next)
    },
    [setUrl]
  )

  const handleToggle = useCallback((id: number) => void toggle(id), [toggle])
  const handleAdd = useCallback((ex: Exercise) => void addToCatalog(ex), [addToCatalog])

  const favoritesSet = useMemo(() => new Set(favorites), [favorites])
  const activeFilters = useMemo(
    () => ({ ...filters, search: debouncedSearch }),
    [filters, debouncedSearch],
  )
  const filtered = useMemo(
    () => filterExercises(localizedExercises, activeFilters, favoritesSet, availableEquipment),
    [localizedExercises, activeFilters, favoritesSet, availableEquipment],
  )
  const hasActiveFilters = useMemo(
    () => Object.values(activeFilters).some(Boolean),
    [activeFilters],
  )

  // Secciones alfabéticas (orden localizado). «Comunes» filtra; aquí nunca reordena canónicamente.
  const sections = useMemo(
    () => sortAndGroupExercises(filtered, lang),
    [filtered, lang],
  )

  // Aplana secciones → filas virtualizadas con su offset en px (consistente con alturas fijas).
  const rows = useMemo<Row[]>(() => {
    const result: Row[] = []
    let offset = 0
    for (const section of sections) {
      result.push({ type: 'header', key: `h-${section.letter}`, section, offset })
      offset += HEADER_HEIGHT + ROW_GAP
      for (const ex of section.items) {
        result.push({ type: 'exercise', key: ex.slug, exercise: ex, offset })
        offset += ROW_HEIGHT + ROW_GAP
      }
    }
    return result
  }, [sections])

  const headers = useMemo(
    () => rows.filter((r): r is Extract<Row, { type: 'header' }> => r.type === 'header'),
    [rows],
  )
  const letterOffsets = useMemo(() => {
    const map = new Map<string, number>()
    for (const h of headers) map.set(h.section.letter, h.offset)
    return map
  }, [headers])
  const presentLetters = useMemo(
    () => new Set(sections.map((s) => s.letter)),
    [sections],
  )
  // Abecedario local: la eñe es letra propia en español.
  const alphabet = useMemo(() => {
    const letters = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
    if (lang === 'es') letters.splice(letters.indexOf('N') + 1, 0, 'Ñ')
    return letters
  }, [lang])

  const [activeLetter, setActiveLetter] = useState<string>(sections[0]?.letter ?? '')
  useEffect(() => {
    setActiveLetter(headers[0]?.section.letter ?? '')
  }, [headers])

  // La letra grande del índice solo muestra letras reales: el grupo «#» (nombres que
  // no empiezan por letra) no ocupa hueco y el sticky cae a la primera letra válida.
  const bigLetter = activeLetter === '#' ? (headers.find((h) => h.section.letter !== '#')?.section.letter ?? '') : activeLetter

  const listRef = useRef<HTMLDivElement | null>(null)
  const [scrollMargin, setScrollMargin] = useState(0)
  const [appHeaderH, setAppHeaderH] = useState(0)
  // Offset del índice sticky = header (con safe-area) + altura del índice (64) + gap (8).
  const [stickyOffset, setStickyOffset] = useState(0)
  // F136.5: el índice se oculta mientras la cabecera real de la sección siga a la vista.
  const [stickyVisible, setStickyVisible] = useState(false)
  // Recalcula la posición de la lista y del índice respecto a la ventana.
  useLayoutEffect(() => {
    const el = listRef.current
    if (el) setScrollMargin(el.getBoundingClientRect().top + window.scrollY)
    const headerH = document.querySelector('header')?.getBoundingClientRect().height ?? 0
    setAppHeaderH(headerH)
    setStickyOffset(headerH + STICKY_BAR_H + 8)
  }, [hasActiveFilters, exercises.length, sections.length])

  // Restaura el scroll de la lista al volver de una ficha (F134/T4): espera a que el
  // virtualizador tenga su margen y filas para no caer al tope.
  useScrollRestoration(scrollMargin > 0 && rows.length > 0)

  // Sección activa según el scroll (debajo del índice sticky).
  useEffect(() => {
    if (headers.length === 0) return
    const onScroll = () => {
      // En el fondo siempre manda la última sección: las últimas letras pueden tener
      // menos filas que el viewport y su cabecera nunca llega a cruzar el sticky.
      // Solo aplica si el documento realmente scrollea: en listas filtradas cortas
      // el fondo coincide con el inicio y forzar la última letra sería mentir.
      const scrollable = document.documentElement.scrollHeight > window.innerHeight + 2
      let letter = headers[0].section.letter
      if (scrollable && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        letter = headers[headers.length - 1].section.letter
      } else {
        const pos = window.scrollY - scrollMargin + stickyOffset
        for (const h of headers) {
          if (h.offset <= pos) letter = h.section.letter
          else break
        }
      }
      setActiveLetter((prev) => (prev === letter ? prev : letter))
      // F136.5: mientras la cabecera real de la sección activa esté a la vista, el
      // índice sticky se oculta para no mostrar dos veces «A · N EJERCICIOS».
      const activeOffset = letterOffsets.get(letter) ?? 0
      const visible = shouldShowStickyIndex(window.scrollY, scrollMargin, activeOffset, appHeaderH)
      setStickyVisible((prev) => (prev === visible ? prev : visible))
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [headers, letterOffsets, scrollMargin, stickyOffset, appHeaderH])

  // Blur-fade (estilo Magic UI) de la letra grande al cambiar de sección.
  const letterRef = useRef<HTMLSpanElement | null>(null)
  const mountedRef = useRef(false)
  useEffect(() => {
    const el = letterRef.current
    if (!el) return
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    if (prefersReducedMotion()) return
    const animation = animate(el, {
      opacity: [0, 1],
      translateY: [8, 0],
      filter: ['blur(6px)', 'blur(0px)'],
      duration: 260,
      ease: 'outCubic',
    })
    return () => {
      animation.pause()
    }
  }, [bigLetter])

  // Salto del rail: lleva la cabecera de la sección justo debajo del índice sticky.
  // `offset` es relativo a la lista; hay que sumar `scrollMargin` para obtener la Y absoluta.
  const jumpTo = useCallback(
    (letter: string) => {
      const offset = letterOffsets.get(letter)
      if (offset === undefined) return
      window.scrollTo({
        top: Math.max(0, scrollMargin + offset - stickyOffset),
        behavior: 'auto',
      })
    },
    [letterOffsets, scrollMargin, stickyOffset],
  )

  // Virtualización por ventana: cabeceras y filas de altura fija, sin medir en el DOM.
  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: (index) => (rows[index]?.type === 'header' ? HEADER_HEIGHT : ROW_HEIGHT),
    gap: ROW_GAP,
    overscan: 6,
    scrollMargin,
    getItemKey: (index) => alphabetRowKeyAt(rows, index),
  })

  return (
    <div>
      <AppHeader
        kicker={t('ejercicios.kicker')}
        title={t('ejercicios.titulo')}
        subtitle={t('ejercicios.subtitulo', { count: filtered.length, total: exercises.length })}
      />
      <div className="space-y-3 px-4 pb-24 pt-2">
        <BackLink to="/mas" />

        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('ejercicios.buscarPlaceholder')}
            aria-label={t('ejercicios.buscarAria')}
            className="h-11 w-full rounded-xl border border-border/70 bg-bg-elevated/40 pl-9 pr-3 text-sm text-fg placeholder:text-muted focus:border-cta focus:outline-none"
          />
        </div>

        <EquipmentFilter />

        <ExerciseFilterBar filters={filters} onChange={setFiltersPatch} hideEquipment />

        {hasActiveFilters && (
          <button
            onClick={() =>
              setUrl({
                q: '',
                muscle: null,
                zone: null,
                category: null,
                onlyFavorites: false,
                onlyCommon: false,
              })
            }
            className="min-h-[44px] text-xs text-accent-soft underline underline-offset-4"
          >
            {t('ejercicios.limpiarFiltros')}
          </button>
        )}

        <div className="flex items-baseline justify-between gap-2 pt-1">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
            {t('ejercicios.indiceLetras')}
          </h2>
          {sections.length > 0 && (
            <span className="text-[10px] tabular-nums text-muted">
              {t('ejercicios.subtitulo', { count: filtered.length, total: exercises.length })}
            </span>
          )}
        </div>

        {sections.length > 0 && (
          <div
            aria-hidden="true"
            className={`sticky top-[var(--app-header-h)] z-20 -mx-4 flex h-12 items-center gap-2 border-b border-border/40 bg-bg/95 px-4 backdrop-blur transition-opacity duration-200 motion-reduce:transition-none ${
              stickyVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <span
              key={bigLetter}
              ref={letterRef}
              aria-hidden
              className="font-display text-3xl font-light leading-none text-gold"
            >
              {bigLetter}
            </span>
            <span className="text-[10px] uppercase tracking-[0.14em] text-muted">
              {bigLetter
                ? t('ejercicios.porLetra', {
                    letra: bigLetter,
                    count: headers.find((h) => h.section.letter === bigLetter)?.section.count ?? 0,
                  })
                : ''}
            </span>
          </div>
        )}

        <div ref={listRef} className="pr-4">
          {filtered.length === 0 ? (
            <EmptyState message={t('ejercicios.vacioFiltros')} />
          ) : (
            <div style={{ height: virtualizer.getTotalSize() }} className="relative">
              {virtualizer.getVirtualItems().map((item) => {
                const row = rows[item.index]
                if (!row) return null
                const height = row.type === 'header' ? HEADER_HEIGHT : ROW_HEIGHT
                return (
                  <div
                    key={item.key}
                    style={{
                      height,
                      transform: `translateY(${item.start - scrollMargin}px)`,
                    }}
                    className="absolute left-0 top-0 w-full"
                  >
                    {row.type === 'header' ? (
                      <div
                        role="heading"
                        aria-level={2}
                        className="flex h-full items-baseline gap-2 px-1 pt-2"
                      >
                        <span className="font-display text-3xl font-light leading-none text-gold">
                          {row.section.letter}
                        </span>
                        <span className="text-[10px] uppercase tracking-[0.14em] text-muted">
                          {t('ejercicios.porLetra', { letra: row.section.letter, count: row.section.count })}
                        </span>
                      </div>
                    ) : (
                      <ExerciseRow
                        exercise={row.exercise}
                        isFavorite={favoritesSet.has(row.exercise.id)}
                        onToggle={handleToggle}
                        onAdd={handleAdd}
                      />
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {sections.length > 0 && (
        <AlphaRail
          alphabet={alphabet}
          activeLetter={activeLetter}
          presentLetters={presentLetters}
          onJump={jumpTo}
        />
      )}

      {pending && (
        <RoutineDestinationSheet
          exerciseName={pending.name}
          onChooseDay={(dayId) => void chooseDay(dayId)}
          onClose={closeSheet}
        />
      )}

      <UndoToast />
    </div>
  )
}