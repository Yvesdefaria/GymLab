// Fila individual del selector de ejercicios (F144.8b): cuerpo→ficha, «+»→alta
// y favorito. Memoizada para no re-renderizar la lista virtualizada.
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Star } from 'lucide-react'
import { MuscleGroupIcon } from '@/components/exercises/MuscleGroupIcon'
import type { AppLanguage } from '@/contracts/language'
import type { Exercise } from '@/domain/types'
import { localizeCategory, localizeEquipmentList, localizeMuscleGroup } from '@/i18n/catalog/labels'
import { localizeExercise } from '@/i18n/catalog/exercises'

export const ExercisePickerRow = memo(
  ({
    exercise,
    isFavorite,
    onInspect,
    onAdd,
    onToggleFavorite,
  }: {
    exercise: Exercise
    isFavorite: boolean
    onInspect: (exercise: Exercise) => void
    onAdd: (exercise: Exercise) => void
    onToggleFavorite: (id: number) => void
  }) => {
    const { t, i18n } = useTranslation()
    const lang = i18n.language as AppLanguage
    const localized = localizeExercise(exercise, lang)
    return (
      <div className="flex h-full w-full min-h-[56px] items-center gap-3 panel rounded-xl px-4 py-3 transition-colors hover:border-gold/80">
        <button
          type="button"
          onClick={() => onInspect(exercise)}
          aria-label={t('workout.verDetalleEjercicio', { nombre: localized.name })}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-bg text-accent">
            <MuscleGroupIcon group={exercise.muscleGroup} className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-fg">{localized.name}</span>
            <span className="block text-xs capitalize text-muted">
              {localizeMuscleGroup(exercise.muscleGroup, lang)} · {localizeEquipmentList(exercise.equipment, lang)} · {localizeCategory(exercise.category ?? 'strength', lang)}
            </span>
          </span>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            void onToggleFavorite(exercise.id)
          }}
          aria-label={isFavorite ? t('workout.quitarFavoritos') : t('workout.anadirFavoritos')}
          aria-pressed={isFavorite}
          className={`relative flex size-10 shrink-0 items-center justify-center rounded-full after:absolute after:-inset-1 after:content-[''] ${
            isFavorite ? 'bg-cta/20 text-cta' : 'text-muted hover:text-accent-soft'
          }`}
        >
          <Star className="size-5" fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          onClick={() => onAdd(exercise)}
          aria-label={t('workout.agregarEjercicio', { nombre: localized.name })}
          className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-bg text-accent transition-colors hover:bg-cta/15"
        >
          <Plus className="size-5" />
        </button>
      </div>
    )
  },
)
ExercisePickerRow.displayName = 'ExercisePickerRow'
