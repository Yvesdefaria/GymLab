// Barra de filtros del catálogo de ejercicios (músculo, categoría, equipo, favoritos).
import { useTranslation } from 'react-i18next'
import { Star, Zap } from 'lucide-react'
import { CATEGORY_OPTIONS, EQUIPMENT_OPTIONS, MUSCLE_GROUPS, muscleZonesOfGroup } from '@/domain/catalog'
import { MuscleGroupIcon } from '@/components/exercises/MuscleGroupIcon'
import type { ExerciseCatalogFilters } from '@/hooks/useExerciseCatalog'
import type { MuscleGroup } from '@/domain/types'
import type { AppLanguage } from '@/contracts/language'
import { localizeCategory, localizeMuscleGroup, localizeMuscleZone, localizeEquipment } from '@/i18n/catalog/labels'
import { HScroll } from '@/components/ui/HScroll'
import { Chip } from '@/components/ui/Chip'

type Props = {
  filters: ExerciseCatalogFilters
  onChange: (patch: Partial<ExerciseCatalogFilters>) => void
  // En el catálogo el equipamiento lo gobierna «Mi equipamiento» (preferencia persistida),
  // así que ahí se oculta esta fila para no duplicar el control. En el selector de sesión
  // se mantiene: allí es una consulta puntual y el catálogo no se filtra por equipamiento.
  hideEquipment?: boolean
}

// Combina los filtros en filas scrolleables; un toque sobre el chip activo lo limpia.
export const ExerciseFilterBar = ({ filters, onChange, hideEquipment = false }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const toggle = (key: 'muscle' | 'category' | 'equipmentQuery', value: string) =>
    onChange({ [key]: filters[key] === value ? null : value } as Partial<ExerciseCatalogFilters>)
  // Al cambiar de grupo, resetea la zona para no quedarse con una inválida del grupo anterior.
  const toggleMuscle = (value: MuscleGroup) =>
    onChange({
      muscle: filters.muscle === value ? null : value,
      zone: null,
    })

  return (
    <div className="space-y-2">
      <HScroll className="pb-1">
        <Chip active={!filters.muscle} onClick={() => onChange({ muscle: null })}>
          {t('ejercicios.filtros.musculo')}
        </Chip>
        {MUSCLE_GROUPS.map((mg) => (
          <Chip key={mg} active={filters.muscle === mg} onClick={() => toggleMuscle(mg)}>
            <MuscleGroupIcon group={mg} className="size-3.5" />
            {localizeMuscleGroup(mg, lang)}
          </Chip>
        ))}
      </HScroll>

      {filters.muscle && muscleZonesOfGroup(filters.muscle).length > 0 && (
        <HScroll className="pb-1">
          <Chip active={!filters.zone} onClick={() => onChange({ zone: null })}>
            {t('ejercicios.filtros.zona')}
          </Chip>
          {muscleZonesOfGroup(filters.muscle).map((zone) => (
            <Chip key={zone} active={filters.zone === zone} onClick={() => onChange({ zone: filters.zone === zone ? null : zone })}>
              {localizeMuscleZone(zone, lang)}
            </Chip>
          ))}
        </HScroll>
      )}

      <HScroll className="pb-1">
        <Chip active={!filters.category} onClick={() => onChange({ category: null })}>
          {t('ejercicios.filtros.categoria')}
        </Chip>
        {CATEGORY_OPTIONS.map((cat) => (
          <Chip key={cat} active={filters.category === cat} onClick={() => toggle('category', cat)}>
            {localizeCategory(cat, lang)}
          </Chip>
        ))}
      </HScroll>

      {!hideEquipment && (
        <HScroll className="pb-1">
          <Chip active={!filters.equipmentQuery} onClick={() => onChange({ equipmentQuery: null })}>
            {t('ejercicios.filtros.equipo')}
          </Chip>
          {EQUIPMENT_OPTIONS.map((eq) => (
            <Chip key={eq} active={filters.equipmentQuery === eq} onClick={() => toggle('equipmentQuery', eq)}>
              {localizeEquipment(eq, lang)}
            </Chip>
          ))}
        </HScroll>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Chip active={filters.onlyCommon} onClick={() => onChange({ onlyCommon: !filters.onlyCommon })}>
          <span className="inline-flex items-center gap-1">
            <Zap className="size-3.5" aria-hidden />
            {t('ejercicios.filtros.comunes')}
          </span>
        </Chip>
        <Chip active={filters.onlyFavorites} onClick={() => onChange({ onlyFavorites: !filters.onlyFavorites })}>
          <span className="inline-flex items-center gap-1">
            <Star className="size-3.5" aria-hidden />
            {t('ejercicios.filtros.favoritos')}
          </span>
        </Chip>
      </div>
    </div>
  )
}
