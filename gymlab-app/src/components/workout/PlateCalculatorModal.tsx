// Modal que calcula qué discos cargar por lado para alcanzar un peso objetivo (calculadora de discos).
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import {
  platesForWeightInUnits,
  MAX_WEIGHT_KG,
  STANDARD_PLATES,
  STANDARD_PLATES_LB,
} from '@/domain/calculators/plates'
import { useSettings } from '@/hooks/useSettings'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'
import { useWeightField } from '@/hooks/useWeightField'
import { applyUnits, formatUnits, parseWeightToKg } from '@/domain/settings'
import { clamp } from '@/domain/numberGuard'
import { DecimalInput } from '@/components/ui/DecimalInput'
import { formatShortfall } from './plateLabels'

type Props = {
  initialKg?: number
  barKg?: number
  onClose: () => void
}

export const PlateCalculatorModal = ({ initialKg = 0, barKg, onClose }: Props) => {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const units = settings.units
  useOverlayDismiss(onClose)
  const [weightInput, setWeightInput] = useWeightField(units, initialKg)

  // DecimalInput no expone autoFocus: se enfoca el input real al montar el modal.
  const focusWeightInput = useCallback((el: HTMLInputElement | null) => {
    if (el) el.focus()
  }, [])

  // Normaliza el input a kg (según unidades del usuario) acotado al rango válido de la calculadora.
  const weightKg = useMemo(
    () => clamp(parseWeightToKg(weightInput ?? 0, units), 0, MAX_WEIGHT_KG),
    [weightInput, units]
  )

  const inventory = units === 'lb' ? settings.plateInventoryLb : settings.plateInventory
  const plates = units === 'lb' ? STANDARD_PLATES_LB : STANDARD_PLATES

  // Combinación de discos para el peso objetivo; se recalcula con peso, barra o inventario.
  const result = useMemo(
    () => platesForWeightInUnits(weightKg, units, inventory, barKg),
    [weightKg, units, inventory, barKg],
  )

  // Cuenta cuántas veces aparece cada disco en la solución, para agrupar las chips del resumen.
  const count = (w: number) => result.perSide.filter((p) => p === w).length

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('workout.calculadoraDiscos')}
        onClick={(e) => e.stopPropagation()}
        className="panel-floating w-full max-w-md p-5 sm:rounded-3xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-fg">{t('workout.discosPorLado')}</h2>
          <button
            onClick={onClose}
            className="relative flex size-10 items-center justify-center rounded-xl border border-border text-muted after:absolute after:-inset-1 after:content-[''] hover:text-fg"
            aria-label={t('workout.cerrar')}
          >
            <X className="size-5" />
          </button>
        </div>

        <label className="mb-1 block kicker">
          {t('workout.pesoObjetivo', { unidad: formatUnits(units) })}
        </label>
        <DecimalInput
          ariaLabel={t('workout.pesoObjetivo', { unidad: formatUnits(units) })}
          value={weightInput}
          onChange={setWeightInput}
          placeholder="60"
          className="h-12 w-full rounded-xl border border-border bg-bg px-3 text-lg font-semibold text-fg focus:border-cta focus:outline-none"
          inputRef={focusWeightInput}
        />

        <div className="mt-4 rounded-2xl border border-gold/40 bg-bg p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted">{t('workout.barra')}</span>
            <span className="font-semibold text-fg">
              {applyUnits(result.barKg, units).toFixed(1)} {formatUnits(units)}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-sm text-muted">{t('workout.discosPorLado')}</span>
            <span className="font-semibold text-fg">
              {result.perSide.length === 0 ? '—' : result.perSide.join(' + ')}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2">
            <span className="text-sm text-muted">{t('workout.totalCargado')}</span>
            <span className="font-display text-lg font-bold text-accent">
              {applyUnits(result.totalLoadedKg, units).toFixed(1)} {formatUnits(units)}
              {!result.exact && ' ≈'}
            </span>
          </div>
          {result.missing.length > 0 && (
            <div className="mt-2 flex items-start justify-between gap-3 border-t border-border/60 pt-2">
              <span className="text-sm text-muted">{t('workout.faltan')}</span>
              <span className="text-right text-sm font-semibold text-warning">
                {t('workout.faltanDiscosValor', { discos: formatShortfall(result.missing, units) })}
              </span>
            </div>
          )}
        </div>

        {result.perSide.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {plates.map((w) => {
              const n = count(w)
              if (n === 0) return null
              return (
                <span
                  key={w}
                  className="rounded-full border border-cta/40 bg-cta/10 px-3 py-1 text-xs font-semibold text-accent-soft"
                >
                  {units === 'lb' ? w : Math.round(applyUnits(w, units))}{formatUnits(units)} ×{n}
                </span>
              )
            })}
          </div>
        )}

        {!result.exact && weightKg > 0 && (
          <p className="mt-3 text-xs text-muted">
            {t('workout.sinDiscosExactos')}
          </p>
        )}
      </div>
    </div>
  )
}
