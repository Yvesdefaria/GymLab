// Cabecera del bloque de ejercicio (F144.8b3): nombre, PR, deload, notas y acciones.
import { MoreHorizontal, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { formatWeight } from '@/domain/settings'
import type { Units } from '@/domain/settings'
import type { PRRecord } from '@/domain/types'

type ExerciseBlockHeaderProps = {
  exerciseName: string
  exerciseSlug?: string
  pr?: PRRecord
  units: Units
  deloadActive?: boolean
  showCappedNotice: boolean
  consolidating: boolean
  note?: string
  onShowActions: () => void
}

export const ExerciseBlockHeader = ({
  exerciseName,
  exerciseSlug,
  pr,
  units,
  deloadActive,
  showCappedNotice,
  consolidating,
  note,
  onShowActions,
}: ExerciseBlockHeaderProps) => {
  const { t } = useTranslation()
  return (
    <div className="mb-2 flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="truncate font-display text-2xl font-medium tracking-wide text-fg">
            {/* El nombre abre la ficha del ejercicio sin abandonar la sesión: el store
                conserva series y descanso, y el back vuelve a este mismo bloque. */}
            {exerciseSlug ? (
              <Link
                to={`/ejercicios/${exerciseSlug}`}
                className="underline-offset-4 transition-colors hover:text-accent-soft hover:underline"
              >
                {exerciseName}
              </Link>
            ) : (
              exerciseName
            )}
          </h3>
          {pr && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-1.5 py-0.5 text-[0.55rem] font-semibold uppercase tracking-wide text-success"
              aria-label={t('workout.prTexto', {
                peso: formatWeight(pr.weightKg, units),
                reps: pr.reps,
                e1rm: formatWeight(pr.estimated1RM, units),
              })}
            >
              <Star className="size-2.5 fill-current" aria-hidden />
              PR {formatWeight(pr.weightKg, units)}
            </span>
          )}
          {deloadActive && (
            <span className="rounded-full border border-cta/40 bg-cta/10 px-1.5 py-0.5 text-[0.55rem] font-semibold uppercase tracking-wide text-accent-soft">
              {t('workout.deload')}
            </span>
          )}
        </div>
        {showCappedNotice && (
          <p className="mt-1 text-[0.65rem] text-muted">{t('workout.cappedByPr')}</p>
        )}
        {consolidating && (
          <p className="mt-1 text-[0.65rem] text-muted">{t('workout.consolidando')}</p>
        )}
        {note && <p className="mt-1 text-xs italic text-muted">{t('workout.nota', { nota: note })}</p>}
      </div>
      <button
        type="button"
        onClick={onShowActions}
        aria-label={t('workout.accionesEjercicio')}
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:text-gold"
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </button>
    </div>
  )
}
