// Selector a pantalla completa para añadir ejercicios a la sesión: búsqueda, filtros, favoritos,
// recientes y lista virtualizada. Datos/derivaciones en useExercisePickerData (F144.8b).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, X, Star, Clock } from 'lucide-react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ExerciseFilterBar } from '@/components/exercises/ExerciseFilterBar'
import { AlphaRail } from '@/components/exercises/AlphaRail'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'
import {
  alphabetRowKeyAt,
  letterAtOffset,
  INDEX_HEADER_HEIGHT,
  INDEX_ROW_GAP,
  INDEX_ROW_HEIGHT,
} from '@/domain/exerciseIndex'
import type { Exercise } from '@/domain/types'
import { ExercisePickerRow } from './ExercisePickerRow'
import { useExercisePickerData } from './useExercisePickerData'

type ExercisePickerProps = {
  // Cuerpo de la fila: abre la ficha del ejercicio (el caller cierra el selector primero).
  onInspect: (exercise: Exercise) => void
  // «+»: ejecuta el alta propia de la superficie (sesión / día de rutina / selección).
  onAdd: (exercise: Exercise) => void
  onClose: () => void
}

export const ExercisePicker = ({ onInspect, onAdd, onClose }: ExercisePickerProps) => {
  const { t } = useTranslation()
  const {
    filters,
    setFiltersPatch,
    exercises,
    loading,
    favoritesSet,
    handleInspect,
    handleAdd,
    handleToggleFavorite,
    filtered,
    sections,
    rows,
    letterOffsets,
    presentLetters,
    alphabet,
    activeLetter,
    setActiveLetter,
    onlyFavActive,
    noFilters,
    recentExercises,
  } = useExercisePickerData({ onInspect, onAdd })

  useOverlayDismiss(onClose)

  // Devuelve el foco al elemento que abrió el selector al cerrar.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    return () => {
      previouslyFocused?.focus?.()
    }
  }, [])

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const listTopRef = useRef<HTMLDivElement | null>(null)
  const [scrollMargin, setScrollMargin] = useState(0)
  // Calcula el margen de scroll cuando cambian los bloques superiores (recientes/filtros) para
  // que el virtualizador no desalinee las filas absolutas respecto al contenido real.
  useLayoutEffect(() => {
    const list = listTopRef.current
    const scrollEl = scrollRef.current
    if (list && scrollEl) {
      setScrollMargin(
        list.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop,
      )
    }
  }, [recentExercises.length, noFilters, filtered.length])

  // Letra activa según el scroll del contenedor (dominio compartido con el catálogo).
  useEffect(() => {
    const el = scrollRef.current
    if (!el || rows.length === 0) return
    const onScroll = () => {
      const pos = el.scrollTop - scrollMargin + 1
      const letter = letterAtOffset(rows, pos)
      setActiveLetter((prev) => (prev === letter ? prev : letter))
    }
    onScroll()
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [rows, scrollMargin, setActiveLetter])

  // Salto del rail: lleva la cabecera de la sección al tope del contenedor.
  const jumpTo = useCallback(
    (letter: string) => {
      const offset = letterOffsets.get(letter)
      if (offset === undefined) return
      scrollRef.current?.scrollTo({ top: Math.max(0, scrollMargin + offset), behavior: 'auto' })
    },
    [letterOffsets, scrollMargin],
  )

  // Lista virtualizada (cabeceras + filas de altura fija): solo monta lo visible más overscan.
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (rows[index]?.type === 'header' ? INDEX_HEADER_HEIGHT : INDEX_ROW_HEIGHT),
    gap: INDEX_ROW_GAP,
    overscan: 6,
    scrollMargin,
    // La derivación (con fallback para índices fuera de rango) vive en el dominio testeado.
    getItemKey: (index) => alphabetRowKeyAt(rows, index),
  })

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('workout.elegirEjercicio')}
      className="fixed inset-0 z-[100] flex flex-col bg-bg pt-[max(0.75rem,env(safe-area-inset-top))]"
    >
      <div className="flex items-center gap-2 border-b border-border p-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFiltersPatch({ search: e.target.value })}
            placeholder={t('workout.buscarEjercicioPlaceholder')}
            aria-label={t('workout.buscarEjercicio')}
            className="h-11 w-full rounded-xl border border-border bg-bg-elevated pl-9 pr-3 text-sm text-fg placeholder:text-muted focus:border-cta focus:outline-none"
            autoFocus
          />
        </div>
        <button
          onClick={onClose}
          aria-label={t('workout.cerrarSelector')}
          className="relative flex size-10 items-center justify-center rounded-xl border border-border bg-bg-elevated text-muted after:absolute after:-inset-1 after:content-[''] hover:text-fg"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <button
        onClick={() => setFiltersPatch({ onlyFavorites: !onlyFavActive })}
        aria-pressed={onlyFavActive}
        className={`mx-4 my-2 flex min-h-[44px] items-center justify-center gap-2 rounded-full border px-3 text-xs font-medium transition-colors ${
          onlyFavActive
            ? 'border-cta bg-cta/20 text-accent-soft'
            : 'border-border text-muted hover:border-cta hover:text-accent-soft'
        }`}
      >
        <Star className="size-3.5" fill={onlyFavActive ? 'currentColor' : 'none'} />
        {t('workout.soloFavoritos')}
      </button>

      <div className="max-h-[38vh] overflow-y-auto border-b border-border px-4 py-2">
        <ExerciseFilterBar filters={filters} onChange={setFiltersPatch} />
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4">
        {recentExercises.length > 0 && (
          <div className="mb-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
              <Clock className="size-3.5" aria-hidden />
              {t('workout.recientes')}
            </p>
            <div className="space-y-2">
              {recentExercises.map((ex) => (
                <ExercisePickerRow
                  key={ex.id}
                  exercise={ex}
                  isFavorite={favoritesSet.has(ex.id)}
                  onInspect={handleInspect}
                  onAdd={handleAdd}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div role="status" aria-label={t('workout.cargandoEjercicios')} className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-[56px] animate-pulse rounded-xl bg-bg-elevated/60" />
            ))}
          </div>
        ) : exercises.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted" role="alert">
            {t('workout.cargaError')}
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{t('workout.sinResultados')}</p>
        ) : (
          <div ref={listTopRef} style={{ height: virtualizer.getTotalSize() }} className="relative">
            {virtualizer.getVirtualItems().map((item) => {
              const row = rows[item.index]
              if (!row) return null
              const height = row.type === 'header' ? INDEX_HEADER_HEIGHT : INDEX_ROW_HEIGHT
              return (
                <div
                  key={item.key}
                  style={{ height, transform: `translateY(${item.start - scrollMargin}px)` }}
                  className="absolute left-0 top-0 w-full"
                >
                  {row.type === 'header' ? (
                    <div role="heading" aria-level={2} className="flex h-full items-center gap-2 px-1">
                      <span className="text-2xl font-bold leading-none text-accent">{row.section.letter}</span>
                      <span className="text-[11px] uppercase tracking-wide text-muted">
                        {t('ejercicios.porLetra', { letra: row.section.letter, count: row.section.count })}
                      </span>
                    </div>
                  ) : (
                    <ExercisePickerRow
                      exercise={row.exercise}
                      isFavorite={favoritesSet.has(row.exercise.id)}
                      onInspect={handleInspect}
                      onAdd={handleAdd}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {sections.length > 0 && (
        <AlphaRail
          alphabet={alphabet}
          activeLetter={activeLetter}
          presentLetters={presentLetters}
          onJump={jumpTo}
        />
      )}
    </div>
  )
}
