// Datos y derivaciones del selector de ejercicios (F144.8b): catálogo, filtros,
// favoritos, recientes y secciones alfabéticas. La virtualización y el scroll
// quedan en ExercisePicker.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  filterExercises,
  EMPTY_FILTERS,
  useExerciseCatalog,
  type ExerciseCatalogFilters,
} from '@/hooks/useExerciseCatalog'
import { useExerciseFavorites, useExerciseRecents } from '@/hooks/useExerciseFavorites'
import {
  alphabetFor,
  buildAlphabetRows,
  letterOffsetsFromRows,
  sortAndGroupExercises,
} from '@/domain/exerciseIndex'
import type { AppLanguage } from '@/contracts/language'
import type { Exercise } from '@/domain/types'
import { localizeExercise } from '@/i18n/catalog/exercises'

export const useExercisePickerData = ({
  onInspect,
  onAdd,
}: {
  onInspect: (exercise: Exercise) => void
  onAdd: (exercise: Exercise) => void
}) => {
  const { i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const [filters, setFilters] = useState<ExerciseCatalogFilters>(EMPTY_FILTERS)
  const { exercises, loading } = useExerciseCatalog()
  const { favorites, toggle } = useExerciseFavorites()
  const { recents } = useExerciseRecents()

  const setFiltersPatch = useCallback(
    (patch: Partial<ExerciseCatalogFilters>) => setFilters((f) => ({ ...f, ...patch })),
    [],
  )

  const handleInspect = useCallback((ex: Exercise) => onInspect(ex), [onInspect])
  const handleAdd = useCallback((ex: Exercise) => onAdd(ex), [onAdd])
  const handleToggleFavorite = useCallback((id: number) => void toggle(id), [toggle])

  const favoritesSet = useMemo(() => new Set(favorites), [favorites])
  // Lista con nombres localizados para que la búsqueda coincida en el idioma activo.
  const localizedExercises = useMemo(
    () => exercises.map((ex) => localizeExercise(ex, lang)),
    [exercises, lang],
  )
  const filtered = useMemo(
    () => filterExercises(localizedExercises, filters, favoritesSet),
    [localizedExercises, filters, favoritesSet],
  )

  // Paridad con el catálogo: secciones alfabéticas con el dominio compartido (orden localizado).
  const sections = useMemo(() => sortAndGroupExercises(filtered, lang), [filtered, lang])

  // Aplana secciones → filas con offset en px (dominio compartido con el catálogo).
  const rows = useMemo(() => buildAlphabetRows(sections), [sections])
  const letterOffsets = useMemo(() => letterOffsetsFromRows(rows), [rows])
  const presentLetters = useMemo(() => new Set(sections.map((s) => s.letter)), [sections])
  // Abecedario local: la eñe es letra propia en español.
  const alphabet = useMemo(() => alphabetFor(lang), [lang])
  const [activeLetter, setActiveLetter] = useState('')
  useEffect(() => {
    setActiveLetter(sections[0]?.letter ?? '')
  }, [sections])

  const onlyFavActive = filters.onlyFavorites
  // Sin filtros activos se muestran los recientes; con filtros, solo el listado filtrado.
  const noFilters = useMemo(
    () =>
      !filters.search &&
      !filters.muscle &&
      !filters.category &&
      !filters.equipmentQuery &&
      !filters.onlyFavorites &&
      !filters.onlyCommon,
    [filters],
  )
  const recentExercises = useMemo(
    () =>
      noFilters
        ? recents
            .map((id) => exercises.find((ex) => ex.id === id))
            .filter((ex): ex is Exercise => Boolean(ex))
        : [],
    [noFilters, recents, exercises],
  )

  return {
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
  }
}
