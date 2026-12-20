// F132.4: detalle de un logro en bottom sheet (solo lectura). El metal, el
// estado y la variante viajan en el subtítulo; la barra es informativa y no
// duplica el contrato data-progress de la tarjeta. F158/T6: un repetible
// muestra su ciclo actual y cada cuánto se puede volver a ganar.
import { useTranslation } from 'react-i18next'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { AchievementMedal } from './AchievementMedal'
import { ACHIEVEMENT_TIERS, type Achievement } from '@/domain/achievements'
import { REPEAT_POLICIES, type CycleProgress } from '@/domain/achievementClaims'
import type { AchievementProgress } from '@/domain/achievementProgress'
import type { AppLanguage } from '@/contracts/language'
import { formatNumber } from '@/lib/intl'

interface AchievementDetailSheetProps {
  achievement: Achievement
  unlocked: boolean
  count: number
  progress?: AchievementProgress
  cycle?: CycleProgress
  variant?: string
  lang: AppLanguage
  onClose: () => void
}

export const AchievementDetailSheet = ({
  achievement,
  unlocked,
  count,
  progress,
  cycle,
  variant,
  lang,
  onClose,
}: AchievementDetailSheetProps) => {
  const { t } = useTranslation()
  const tier = ACHIEVEMENT_TIERS[achievement.id] ?? 'bronze'
  const state = unlocked
    ? t('achievements.metal.chapaDesbloqueada')
    : t('achievements.metal.chapaBloqueada')
  const variantLabel = variant ? t(`achievements.collectibles.${variant}` as never) : null
  const subtitle = [t(`achievements.tier.${tier}` as never), state, variantLabel]
    .filter(Boolean)
    .join(' · ')
  const shown = cycle ?? progress
  const hasProgress = shown !== undefined && shown.target > 0
  const pct = hasProgress ? Math.min(100, (shown.current / shown.target) * 100) : 0

  // Intervalo de repetición (F158/T6): período de la política o bloque de racha.
  const policy = REPEAT_POLICIES[achievement.id]
  const repeatHint = policy
    ? policy.kind === 'period'
      ? t('achievements.detail.repeatPeriod', {
          cycle: t(`achievements.cycleUnit.${policy.unit}` as never),
        })
      : policy.kind === 'run'
        ? t(
            policy.unit === 'week'
              ? 'achievements.detail.repeatRunWeeks'
              : 'achievements.detail.repeatRunDays',
            { count: policy.blockSize },
          )
        : policy.kind === 'event'
          ? t('achievements.detail.repeatEvent')
          : t('achievements.detail.repeatCumulative')
    : null

  return (
    <BottomSheet
      title={t(achievement.titleKey as never)}
      subtitle={subtitle}
      onClose={onClose}
    >
      <div className="mt-3 flex items-start gap-3">
        <AchievementMedal achievement={achievement} unlocked={unlocked} count={0} variant={variant} />
        <p className="mt-1 text-sm text-muted">{t(achievement.descriptionKey as never)}</p>
      </div>

      {achievement.conditionKey && (
        <div className="mt-3 border-t border-border/40 pt-2">
          <p className="kicker">{t('achievements.detail.condition')}</p>
          <p className="mt-1 text-xs text-fg">{t(achievement.conditionKey as never)}</p>
        </div>
      )}

      {hasProgress && (
        <div className="mt-3 border-t border-border/40 pt-2">
          {cycle && (
            <p className="text-xs font-semibold text-fg">{t(cycle.labelKey as never)}</p>
          )}
          <div className="h-[2px] overflow-hidden rounded-full bg-border/30" aria-hidden>
            <div className="h-full rounded-full bg-cta" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">
            {t('achievements.progress.count', {
              current: formatNumber(shown.current, lang),
              target: formatNumber(shown.target, lang),
            })}
          </p>
        </div>
      )}

      {repeatHint && <p className="mt-2 text-xs text-muted">{repeatHint}</p>}

      {count > 0 && (
        <p data-times-earned={count} className="mt-2 text-xs text-gold-bright">
          {t('achievements.metal.vecesConseguido', { count })}
        </p>
      )}

      <Button variant="outline" size="md" className="mt-4 w-full" onClick={onClose}>
        {t('layout.confirm.close')}
      </Button>
    </BottomSheet>
  )
}
