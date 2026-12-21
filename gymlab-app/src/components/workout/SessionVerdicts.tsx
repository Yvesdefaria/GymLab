// Veredictos de la próxima sesión (F155.3). La lista es presentacional: recibe el
// resultado ya calculado por el dominio y solo lo pinta. Sin reglas en la UI.
import { useTranslation } from 'react-i18next'
import type { ProgressionVerdict } from '@/domain/progression'
import { applyUnits, formatUnits, type Units } from '@/domain/settings'
import type { SessionVerdict } from '@/hooks/useSessionVerdicts'
import { useSessionVerdicts } from '@/hooks/useSessionVerdicts'
import { useSettings } from '@/hooks/useSettings'
import { useWorkout } from '@/hooks/useWorkouts'
import { useTrainingStats } from '@/hooks/achievements/TrainingStatsContext'

const CHIP: Record<ProgressionVerdict, string> = {
  up: 'border-gold/40 bg-gold/10 text-gold',
  hold: 'border-border bg-bg-elevated text-muted',
  down: 'border-warning/40 bg-warning/10 text-warning',
  deload: 'border-warning/40 bg-warning/10 text-warning',
  'no-plan': 'border-border bg-bg-elevated text-muted',
}

const VERDICT_LABEL = {
  up: 'session.veredictoSubir',
  hold: 'session.veredictoMantener',
  down: 'session.veredictoBajar',
  deload: 'session.veredictoDeload',
  'no-plan': 'session.veredictoSinPlan',
} as const

export const SessionVerdictList = ({ verdicts, units }: { verdicts: SessionVerdict[]; units: Units }) => {
  const { t } = useTranslation()

  const suggestion = (verdict: SessionVerdict): string => {
    const result = verdict.result
    if (result.verdict === 'no-plan') return t('session.sinPlanRegistrado')
    if (result.weightKg == null) {
      return t('session.sugerenciaReps', { reps: result.reps ?? '' })
    }
    if (result.verdict === 'hold') {
      return `${t('session.mismoPeso')} · ${t('session.buscaReps', { reps: result.reps ?? '' })}`
    }
    return `${applyUnits(result.weightKg, units).toFixed(1)} ${formatUnits(units)} · ${result.reps}`
  }

  return (
    <section className="w-full border-b border-border/40 pb-4 text-left">
      <h2 className="kicker">{t('session.proximaSesion')}</h2>
      <ul className="mt-2">
        {verdicts.map((verdict) => (
          <li
            key={verdict.exerciseId}
            className="flex items-start gap-2 border-t border-border/10 py-1.5 first:border-t-0 first:pt-0"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] text-fg">{verdict.name}</p>
              <p className="text-[10px] text-muted">{suggestion(verdict)}</p>
            </div>
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${CHIP[verdict.result.verdict]}`}
            >
              {t(VERDICT_LABEL[verdict.result.verdict])}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export const SessionVerdicts = ({ workoutId }: { workoutId: number }) => {
  const { workout, sets } = useWorkout(workoutId)
  const { workouts, completedSets } = useTrainingStats()
  const { ready, verdicts } = useSessionVerdicts(workout, sets, {
    workouts,
    sets: completedSets,
  })
  const { settings } = useSettings()
  if (!ready || verdicts.length === 0) return null
  return <SessionVerdictList verdicts={verdicts} units={settings.units} />
}
