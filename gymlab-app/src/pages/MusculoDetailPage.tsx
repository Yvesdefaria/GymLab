// Detalle del explorador (F155.2): ejercicios donde el músculo es objetivo principal y
// donde solo trabaja de asistencia, con el mejor peso registrado en un PR.
import { Link, useParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AppHeader } from '@/components/layout/AppHeader'
import { BackLink } from '@/components/ui/BackLink'
import { MUSCLE_LABEL_KEYS } from '@/components/body/muscleLabels'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'
import type { AppLanguage } from '@/contracts/language'
import { applyUnits, formatUnits } from '@/domain/settings'
import type { Exercise } from '@/domain/types'
import { useMuscleExplorer } from '@/hooks/useMuscleExplorer'
import { useSettings } from '@/hooks/useSettings'
import { localizeExercise } from '@/i18n/catalog/exercises'

export const MusculoDetailPage = () => {
  const { t, i18n } = useTranslation()
  const { slug } = useParams()
  const { ready, counts, primaryOf, secondaryOf, bestWeightOf } = useMuscleExplorer()
  const { settings } = useSettings()
  const lang = i18n.language as AppLanguage
  const muscle = MUSCLE_SLUGS.includes(slug as MuscleSlug) ? (slug as MuscleSlug) : null

  if (!muscle) {
    return (
      <div>
        <AppHeader title={t('musculos.titulo')} />
        <div className="px-4 pb-24">
          <BackLink to="/musculos" />
          <p className="py-4 text-sm text-muted">{t('musculos.noEncontrado')}</p>
        </div>
      </div>
    )
  }

  const primary = primaryOf(muscle)
  const secondary = secondaryOf(muscle)

  const row = (exercise: Exercise) => {
    const best = bestWeightOf(exercise.id)
    return (
      <Link
        key={exercise.id}
        to={`/ejercicios/${exercise.slug}`}
        className="flex min-h-[44px] items-center gap-2 border-t border-border/10 first:border-t-0"
      >
        <span className="min-w-0 flex-1 truncate text-[12px] text-fg">
          {localizeExercise(exercise, lang).name}
        </span>
        <span className="shrink-0 text-[11px] tabular-nums text-muted">
          {best === undefined
            ? t('musculos.sinPeso')
            : `${applyUnits(best, settings.units).toFixed(1)} ${formatUnits(settings.units)}`}
        </span>
        <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
      </Link>
    )
  }

  return (
    <div>
      <AppHeader
        kicker={t('musculos.kicker')}
        title={t(MUSCLE_LABEL_KEYS[muscle])}
        subtitle={t('musculos.subtituloDetalle')}
      />
      <div className="px-4 pb-24">
        <BackLink to="/musculos" />
        {!ready ? (
          <p className="py-4 text-sm text-muted">{t('musculos.cargando')}</p>
        ) : (
          <>
            <p className="py-2 text-xs text-muted">
              {t('musculos.resumen', {
                primary: counts[muscle].primary,
                secondary: counts[muscle].secondary,
              })}
            </p>

            <section className="border-t border-border/40 pt-3">
              <h2 className="kicker">{t('musculos.objetivoPrincipal', { count: primary.length })}</h2>
              <div className="mt-1">
                {primary.length > 0 ? (
                  primary.map(row)
                ) : (
                  <p className="py-3 text-xs text-muted">{t('musculos.sinEjercicios')}</p>
                )}
              </div>
            </section>

            <section className="mt-4 border-t border-border/40 pt-3">
              <h2 className="kicker">{t('musculos.tambien', { count: secondary.length })}</h2>
              <div className="mt-1">
                {secondary.length > 0 ? (
                  secondary.map(row)
                ) : (
                  <p className="py-3 text-xs text-muted">{t('musculos.sinEjercicios')}</p>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  )
}
