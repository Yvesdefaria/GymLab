// Hook y utilidades de filtrado para el catálogo de ejercicios.
import { useContext } from 'react'
import {
  ExerciseCatalogContext,
  type ExerciseCatalogValue,
} from './exerciseCatalogContext'
import { exerciseRepo } from '@/data/repositories/facades/catalog'
import { useLiveList } from './useLiveList'
import { COMMON_EXERCISE_SLUGS } from '@/domain/catalog'
import { fits } from '@/domain/equipmentMatch'
import type { Equipment, Exercise, ExerciseCategory, MuscleGroup, MuscleZone } from '@/domain/types'

export type ExerciseCatalogFilters = {
  search: string
  muscle: MuscleGroup | null
  zone: MuscleZone | null
  category: ExerciseCategory | null
  // Consulta puntual y efímera de equipo (selector de sesión). NO es «mi gym»:
  // la disponibilidad persistida viaja aparte, como parámetro de filterExercises.
  equipmentQuery: Equipment | null
  onlyFavorites: boolean
  onlyCommon: boolean
}

// Filtros vacíos por defecto para iniciar el catálogo sin criterios aplicados.
export const EMPTY_FILTERS: ExerciseCatalogFilters = {
  search: '',
  muscle: null,
  zone: null,
  category: null,
  equipmentQuery: null,
  onlyFavorites: false,
  onlyCommon: false,
}

// Catálogo compartido por el provider: mismas lecturas para todos los consumidores.
export const useExerciseCatalog = (): ExerciseCatalogValue => {
  const value = useContext(ExerciseCatalogContext)
  if (!value) throw new Error('useExerciseCatalog requiere <ExerciseCatalogProvider>')
  return value
}

// Ejercicios por ids (F144.6): el detalle de sesión y «repetir última» resuelven
// solo los ids que necesitan sin importar el repositorio.
export const useExercisesByIds = (ids: number[]) => {
  const exercises = useLiveList(() => exerciseRepo.getByIds(ids), [ids])
  return { exercises }
}

// Función pura que aplica todos los filtros activos sobre la lista de ejercicios.
// `availableEquipment` es el equipamiento declarado por el usuario («mi gym»): es una
// preferencia persistida, no un filtro efímero de la barra. Vacío = sin filtro (se ve todo),
// de modo que nunca se esconde el catálogo por no haber configurado nada todavía.
export const filterExercises = (
  exercises: Exercise[],
  filters: ExerciseCatalogFilters,
  favorites: ReadonlySet<number>,
  availableEquipment: readonly Equipment[] = [],
): Exercise[] => {
  const commonSet = new Set(COMMON_EXERCISE_SLUGS)
  const filtered = exercises.filter((ex) => {
    const q = filters.search.trim().toLowerCase()
    const matchSearch =
      !q ||
      ex.name.toLowerCase().includes(q) ||
      ex.equipment.some((e) => e.toLowerCase().includes(q)) ||
      ex.muscleGroup.toLowerCase().includes(q)
    const matchMuscle = !filters.muscle || ex.muscleGroup === filters.muscle
    const matchZone = !filters.zone || (ex.muscleZones ?? []).includes(filters.zone)
    const matchCategory = !filters.category || (ex.category ?? 'strength') === filters.category
    // Consulta: al menos uno de los equipos del ejercicio coincide.
    const matchEquipmentQuery = !filters.equipmentQuery || ex.equipment.includes(filters.equipmentQuery)
    // Disponibilidad: SUBCONJUNTO (regla única en `fits`). Con barra y sin banco,
    // ['barra','banco'] NO es disponible; el peso corporal siempre lo es (F116).
    const matchEquipment = fits(ex.equipment, availableEquipment)
    const matchFav = !filters.onlyFavorites || favorites.has(ex.id)
    const matchCommon = !filters.onlyCommon || commonSet.has(ex.slug)
    return (
      matchSearch &&
      matchMuscle &&
      matchZone &&
      matchCategory &&
      matchEquipmentQuery &&
      matchEquipment &&
      matchFav &&
      matchCommon
    )
  })
  // Con «Comunes» activo se respeta el orden canónico de COMMON_EXERCISE_SLUGS.
  if (filters.onlyCommon) {
    const indexOf = new Map(COMMON_EXERCISE_SLUGS.map((slug, i) => [slug, i]))
    filtered.sort((a, b) => (indexOf.get(a.slug) ?? 0) - (indexOf.get(b.slug) ?? 0))
  }
  return filtered
}
