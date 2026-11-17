// Explorador de músculos (F155.2): los 18 slugs con cuántos ejercicios los tienen como
// objetivo principal y cuántos solo los trabajan. Lectura pura; el detalle vive en /musculos/:slug.
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AppHeader } from '@/components/layout/AppHeader'
import { BackLink } from '@/components/ui/BackLink'
import { MUSCLE_LABEL_KEYS } from '@/components/body/muscleLabels'
import { MUSCLE_SLUGS } from '@/domain/muscleMap'
import { useMuscleExplorer } from '@/hooks/useMuscleExplorer'

export const MusculosPage = () => {
  const { t } = useTranslation()
  const { ready, counts } = useMuscleExplorer()

  return (
    <div>
      <AppHeader
        kicker={t('musculos.kicker')}
        title={t('musculos.titulo')}
        subtitle={t('musculos.subtitulo')}
      />
      <div className="px-4 pb-24">
        <BackLink to="/cuerpo" />
        {!ready ? (
          <p className="py-4 text-sm text-muted">{t('musculos.cargando')}</p>
        ) : (
          <div>
            {MUSCLE_SLUGS.map((slug) => (
              <Link
                key={slug}
                to={`/musculos/${slug}`}
                className="flex min-h-[52px] items-center gap-3 border-t border-border/10 first:border-t-0"
              >
                <span className="min-w-0 flex-1 truncate text-sm text-fg">
                  {t(MUSCLE_LABEL_KEYS[slug])}
                </span>
                <span className="shrink-0 text-[10px] tabular-nums text-muted">
                  {t('musculos.conteo', {
                    primary: counts[slug].primary,
                    secondary: counts[slug].secondary,
                  })}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
