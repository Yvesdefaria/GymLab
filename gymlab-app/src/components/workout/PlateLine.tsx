// Desglose de discos inline por serie (F155.4/F155.6): set estándar o inventario del usuario.
// Solo formatea el resultado de platesForWeight; no recalcula la distribución.
import { useTranslation } from 'react-i18next'
import { defaultBarKgForUnits, platesForWeightInUnits } from '@/domain/calculators/plates'
import { formatWeight, type Units } from '@/domain/settings'
import { useSettings } from '@/hooks/useSettings'
import { formatShortfall } from './plateLabels'

type Props = {
  weightKg: number
  units: Units
  barKg?: number | null
}

export const PlateLine = ({ weightKg, units, barKg }: Props) => {
  const { t } = useTranslation()
  const { settings } = useSettings()
  if (!(weightKg > 0)) return null
  const barForUnits = barKg ?? defaultBarKgForUnits(units)
  if (weightKg < barForUnits) {
    return <span className="text-[9px] text-muted">{t('workout.pesoMenorBarra')}</span>
  }

  const inventory = units === 'lb' ? settings.plateInventoryLb : settings.plateInventory
  const result = platesForWeightInUnits(weightKg, units, inventory, barKg)

  return (
    <span className="flex flex-wrap items-center justify-center gap-1 text-[9px] text-muted">
      {result.perSide.length === 0 ? (
        <span>{t('workout.soloBarra')}</span>
      ) : (
        <>
          <span>{t('workout.porLado')}</span>
          {result.perSide.map((plate, index) => (
            <span key={`${plate}-${index}`} className="rounded bg-bg-elevated px-1 tabular-nums">
              {plate}
            </span>
          ))}
        </>
      )}
      {!result.exact &&
        (result.missing.length > 0 ? (
          <span className="text-warning">
            {t('workout.faltanDiscos', { discos: formatShortfall(result.missing, units) })}
          </span>
        ) : (
          <span className="text-warning">
            {t('workout.faltanKg', { peso: formatWeight(weightKg - result.totalLoadedKg, units) })}
          </span>
        ))}
    </span>
  )
}
