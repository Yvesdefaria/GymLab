// Inventario de discos (F155.6): pares por medida. Sin inventario la app sigue
// diciendo el faltante en kg; con inventario dice qué discos y cuántos faltan por lado.
import { useTranslation } from 'react-i18next'
import { STANDARD_PLATES } from '@/domain/calculators/plates'
import { useSetting, useUpdateSettings } from '@/hooks/useSettings'
import { SectionLabel, Toggle, NumberField, settingsGroupClass, settingsRowClass } from './SettingsUI'

const MAX_PAIRS = 20

export const PlatesSection = () => {
  const { t } = useTranslation()
  const update = useUpdateSettings()
  const inventory = useSetting('plateInventory')
  const enabled = inventory !== undefined

  const setPairs = (plate: number, value: number) => {
    const pairs = Math.max(0, Math.min(MAX_PAIRS, Math.round(value)))
    void update({ plateInventory: { ...inventory, [String(plate)]: pairs } })
  }

  return (
    <section className={settingsGroupClass} data-testid="plates-section">
      <SectionLabel>{t('ajustes.discos')}</SectionLabel>
      <Toggle
        checked={enabled}
        onChange={(on) => void update({ plateInventory: on ? {} : undefined })}
        label={t('ajustes.discosTitulo')}
        description={t('ajustes.discosDesc')}
      />
      {enabled &&
        STANDARD_PLATES.map((plate) => (
          <div key={plate} className={`${settingsRowClass} border-t border-border/30`}>
            <p className="text-sm text-fg">{t('ajustes.discosDe', { peso: plate })}</p>
            <NumberField
              value={inventory?.[String(plate)] ?? 0}
              onChange={(value) => setPairs(plate, value)}
              label={t('ajustes.discosDe', { peso: plate })}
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
