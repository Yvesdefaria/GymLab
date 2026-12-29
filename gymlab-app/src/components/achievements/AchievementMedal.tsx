// Chapa-medalla de un logro: metal por tier, forma por dificultad, emblema
// sólido y cinta de tela. Sin número: el nivel se lee en el color.
import type { I18nKey } from '@/contracts/i18nKey'
import { useTranslation } from 'react-i18next'
import { ACHIEVEMENT_TIERS, type Achievement } from '@/domain/achievements'
import { MedalSvg } from './MedalSvg'
import {
  LOCKED_RIBBON,
  RIBBON_BY_VARIANT,
  RIBBON_DEFAULT,
  SHAPE_BY_TIER,
  type MedalShape,
} from './medalPalette'

// Alturas: el metal visible es ~73 % del alto total (el resto es la cinta).
const SIZES = { sm: 72, md: 88, lg: 112 } as const

interface AchievementMedalProps {
  achievement: Achievement
  unlocked: boolean
  /** Se conserva por compatibilidad con los callers; la chapa no lo pinta. */
  count: number
  size?: keyof typeof SIZES
  /** Variante cosmética (F95.1): re-tiñe la cinta. */
  variant?: string
  /** Fuerza la forma; por defecto se deriva del tier. */
  shape?: MedalShape
}

export const AchievementMedal = ({
  achievement,
  unlocked,
  size = 'md',
  variant,
  shape,
}: AchievementMedalProps) => {
  const { t } = useTranslation()
  const tier = ACHIEVEMENT_TIERS[achievement.id] ?? 'bronze'
  const medalShape = shape ?? SHAPE_BY_TIER[tier]
  const ribbon = !unlocked
    ? LOCKED_RIBBON
    : variant
      ? (RIBBON_BY_VARIANT[variant] ?? RIBBON_DEFAULT)
      : RIBBON_DEFAULT

  const stateLabel = unlocked
    ? t('achievements.metal.chapaDesbloqueada')
    : t('achievements.metal.chapaBloqueada')
  const variantLabel = variant ? `, ${t(`achievements.collectibles.${variant}` as I18nKey)}` : ''
  // El metal sale de i18n (antes estaba fijo en español); en minúscula porque
  // va dentro de la frase del aria-label.
  const metalLabel = String(t(`achievements.tier.${tier}`)).toLocaleLowerCase()
  const ariaLabel = `${t(achievement.titleKey)}, ${metalLabel}, ${stateLabel}${variantLabel}`

  return (
    <span
      role="img"
      data-achievement={achievement.id}
      data-tier={tier}
      data-shape={medalShape}
      {...(variant ? { 'data-variant': variant } : {})}
      aria-label={ariaLabel}
      className="inline-block"
    >
      <MedalSvg
        tier={tier}
        shape={medalShape}
        emblem={achievement.icon}
        locked={!unlocked}
        ribbon={ribbon}
        height={SIZES[size]}
      />
    </span>
  )
}
