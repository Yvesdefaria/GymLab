// Hoja de cobertura planeada de la rutina (F155.1). Informativa y neutral: no bloquea
// Guardar ni juzga la intención; muestra series directas por músculo sumando todos los días.
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { MuscleDummy } from '@/components/body/MuscleDummy'
import { MUSCLE_LABEL_KEYS } from '@/components/body/muscleLabels'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'
import type { RoutineCoverage } from '@/hooks/useRoutineCoverage'
import { SECONDARY_MUSCLES } from '@/domain/plannedCoverage'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'

type Props = {
  coverage: RoutineCoverage
  onClose: () => void
}

export const RoutineCoverageSheet = ({ coverage, onClose }: Props) => {
  const { t } = useTranslation()
  useOverlayDismiss(onClose)

  // El mapa normaliza contra el músculo más trabajado; 0 se queda apagado.
  const heat: Partial<Record<MuscleSlug, number>> = {}
  for (const slug of MUSCLE_SLUGS) {
    heat[slug] = coverage.maxDirect > 0 ? coverage.direct[slug] / coverage.maxDirect : 0
  }

  const empty = coverage.ready && coverage.plannedSets === 0
  const title = t('rutinas.builder.coberturaTitulo')

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="panel-floating max-h-[85dvh] w-full max-w-md overflow-y-auto scrollbar-hidden rounded-t-3xl p-5 sm:rounded-3xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p className="kicker">{t('rutinas.builder.cobertura')}</p>
            <h2 className="font-display text-lg font-bold text-fg">{title}</h2>
            {coverage.ready && !empty ? (
              <p className="mt-1 text-xs text-muted">
                {coverage.dayCount === 1
                  ? t('rutinas.builder.coberturaResumenUnDia', { series: coverage.plannedSets })
                  : t('rutinas.builder.coberturaResumen', {
                      series: coverage.plannedSets,
                      count: coverage.dayCount,
                    })}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="relative flex size-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted after:absolute after:-inset-1 after:content-[''] hover:text-fg"
            aria-label={t('rutinas.builder.coberturaCerrar')}
          >
            <X className="size-5" />
          </button>
        </div>

        {!coverage.ready ? (
          <p className="py-10 text-center text-sm text-muted">{t('rutinas.builder.coberturaCargando')}</p>
        ) : empty ? (
          <div className="space-y-3">
            <MapPair heat={heat} />
            <p className="text-center text-sm text-muted">{t('rutinas.builder.coberturaVacio')}</p>
          </div>
        ) : (
          <div className="space-y-4">
            <MapPair heat={heat} />

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[10px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-6 rounded-sm bg-gold/80" aria-hidden />
                {t('rutinas.builder.coberturaLeyendaDirectas')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-sm border border-border bg-muted/10" aria-hidden />
                {t('rutinas.builder.coberturaLeyendaSin')}
              </span>
            </div>

            <section>
              <h3 className="kicker">{t('rutinas.builder.coberturaTop')}</h3>
              <ul className="mt-2 space-y-1.5">
                {coverage.top.map((slug) => (
                  <li key={slug} className="flex items-center gap-2 text-xs">
                    <span className="w-24 shrink-0 truncate text-muted">{t(MUSCLE_LABEL_KEYS[slug])}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-bg-elevated">
                      <span
                        className="block h-full rounded-full bg-gold"
                        style={{ width: `${Math.round((coverage.direct[slug] / coverage.maxDirect) * 100)}%` }}
                      />
                    </span>
                    <span className="w-6 text-right tabular-nums text-fg">{coverage.direct[slug]}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h3 className="kicker">{t('rutinas.builder.coberturaSinSeries', { count: coverage.mainMissing.length })}</h3>
              {coverage.mainMissing.length === 0 ? (
                <p className="mt-2 text-xs text-muted">{t('rutinas.builder.coberturaSinSeriesVacio')}</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {coverage.mainMissing.map((slug) => (
                    <li key={slug} className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-fg">{t(MUSCLE_LABEL_KEYS[slug])}</span>
                      <span className="text-muted">
                        {coverage.assistance[slug] > 0
                          ? t('rutinas.builder.coberturaSoloAsistencia', {
                              series: coverage.assistance[slug].toFixed(1),
                            })
                          : '0'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="kicker">{t('rutinas.builder.coberturaTambien')}</h3>
              <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-muted">
                {SECONDARY_MUSCLES.map((slug) => (
                  <li key={slug} className="flex items-center justify-between gap-2">
                    <span className="truncate">{t(MUSCLE_LABEL_KEYS[slug])}</span>
                    <span className="tabular-nums">{coverage.direct[slug]}</span>
                  </li>
                ))}
              </ul>
            </section>

            <p className="border-t border-border/40 pt-3 text-[10px] leading-relaxed text-muted">
              {t('rutinas.builder.coberturaNota')}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

// Dos vistas del mapa con la misma escala: frente y espalda juntas, como en el diseño.
const MapPair = ({ heat }: { heat: Partial<Record<MuscleSlug, number>> }) => {
  const { t } = useTranslation()
  return (
    <div className="flex items-start justify-center gap-1">
      {(['front', 'back'] as const).map((view) => (
        <div key={view} className="w-1/2">
          <MuscleDummy fatigue={{}} heat={heat} view={view} showLegend={false} />
          <p className="mt-1 text-center text-[9px] uppercase tracking-wide text-muted">
            {t(view === 'front' ? 'rutinas.builder.coberturaMapaFrente' : 'rutinas.builder.coberturaMapaEspalda')}
          </p>
        </div>
      ))}
    </div>
  )
}
