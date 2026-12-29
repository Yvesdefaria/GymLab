// Inventario de discos (F155.6/F160 S1): pares por medida en la unidad activa. Los
// inventarios kg y lb son independientes; sin inventario el faltante se dice en la unidad.
import { useTranslation } from 'react-i18next'
import { STANDARD_PLATES, STANDARD_PLATES_LB, type PlateInventory } from '@/domain/calculators/plates'
import { formatUnits } from '@/domain/settings'
import { useSetting, useUpdateSettings } from '@/hooks/useSettings'
import { SectionLabel, Toggle, NumberField, settingsGroupClass, settingsRowClass } from './SettingsUI'

const MAX_PAIRS = 20

export const PlatesSection = () => {
  const { t } = useTranslation()
  const update = useUpdateSettings()
  const units = useSetting('units')
  const inventoryKg = useSetting('plateInventory')
  const inventoryLb = useSetting('plateInventoryLb')
  const isLb = units === 'lb'
  const inventory = isLb ? inventoryLb : inventoryKg
  const plates = isLb ? STANDARD_PLATES_LB : STANDARD_PLATES
  const unidad = formatUnits(units)
  const enabled = inventory !== undefined

  const saveInventory = (next: PlateInventory | undefined) =>
    void update(isLb ? { plateInventoryLb: next } : { plateInventory: next })

  const setPairs = (plate: number, value: number) => {
    const pairs = Math.max(0, Math.min(MAX_PAIRS, Math.round(value)))
    saveInventory({ ...inventory, [String(plate)]: pairs })
  }

  return (
    <section className={settingsGroupClass} data-testid="plates-section">
      <SectionLabel>{t('ajustes.discos')}</SectionLabel>
      <Toggle
        checked={enabled}
        onChange={(on) => saveInventory(on ? {} : undefined)}
        label={t('ajustes.discosTitulo')}
        description={t('ajustes.discosDesc', { unidad })}
      />
      {enabled &&
        plates.map((plate) => (
          <div key={plate} className={`${settingsRowClass} border-t border-border/30`}>
            <p className="text-sm text-fg">{t('ajustes.discosDe', { peso: plate, unidad })}</p>
            <NumberField
              value={inventory?.[String(plate)] ?? 0}
              onChange={(value) => setPairs(plate, value)}
              label={t('ajustes.discosDe', { peso: plate, unidad })}
              min={0}
              max={MAX_PAIRS}
              mode="integer"
              suffix={t('ajustes.pares')}
            />
          </div>
        ))}
    </section>
  )
}
