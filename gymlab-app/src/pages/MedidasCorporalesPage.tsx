// Página /cuerpo/medidas (vía /calculadoras): registro de medidas por zona con upsert diario.
// Composición fina: form de zonas, selector sexo/altura, ratios y evolución en piezas reutilizables
// (MeasurementField, SexSelector, BodySaveButton, BodyRatiosCard, MeasurementsEntriesCard, BodyMeasurementsChart).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Ruler } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { BodyLogLayout } from '@/components/body-log/BodyLogLayout'
import { CalculatorSection } from '@/components/calculators/CalculatorSection'
import { ChartCardVariantProvider } from '@/components/charts/ChartCardVariant'
import { InfoTip } from '@/components/ui/InfoTip'
import { BodyMeasurementsChart } from '@/components/body/BodyMeasurementsChart'
import { MeasurementField } from '@/components/body/MeasurementField'
import { SexSelector } from '@/components/body/SexSelector'
import { BodySaveButton } from '@/components/body/BodySaveButton'
import { BodyRatiosCard } from '@/components/body/BodyRatiosCard'
import { MeasurementsEntriesCard } from '@/components/body/MeasurementsEntriesCard'
import { DecimalInput } from '@/components/ui/DecimalInput'
import { useBodyMeasurements } from '@/hooks/useBodyMeasurements'
import { useMetaValue } from '@/hooks/useMetaValue'
import { useMetaActions } from '@/hooks/useMetaActions'
import { BODY_SEX_KEY, HEIGHT_KEY } from '@/domain/profileMeta'
import { BODY_ZONES, MINIMAL_BODY_ZONES } from '@/domain/bodyMeasurements'
import { localizeBodyGuide } from '@/i18n/catalog/bodyGuidesEn'
import type { AppLanguage } from '@/contracts/language'
import type { BodyZone, Sex } from '@/domain/types'

// Zonas mínimas (alimentan los ratios WHtR/WHR); el resto son opcionales.
const MINIMAL_ZONES = new Set<BodyZone>(MINIMAL_BODY_ZONES)

export const MedidasCorporalesPage = () => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const { entries, saveToday, today } = useBodyMeasurements()
  const { setJson } = useMetaActions()
  const [values, setValues] = useState<Partial<Record<BodyZone, number>>>({})
  const [error, setError] = useState<string | null>(null)

  const height = useMetaValue<number>(HEIGHT_KEY, 0)
  const [heightInput, setHeightInput] = useState<number | undefined>(undefined)
  const [heightError, setHeightError] = useState<string | null>(null)
  useEffect(() => {
    if (height) setHeightInput(height)
  }, [height])

  const sex = useMetaValue<Sex>(BODY_SEX_KEY, 'male')

  // Si ya hay medidas de hoy, se rehidrata el formulario con esos valores.
  const todayValuesJson = useMemo(
    () => (today ? JSON.stringify(today.values) : ''),
    [today],
  )
  useEffect(() => {
    if (!todayValuesJson) {
      setValues({})
      return
    }
    try {
      // Los valores guardados ya son números; se rehidratan tal cual.
      const parsed = JSON.parse(todayValuesJson) as Partial<Record<BodyZone, number>>
      setValues(parsed)
    } catch {
      setValues({})
    }
  }, [todayValuesJson])

  const handleChange = useCallback((key: BodyZone, value: number | undefined) => {
    setValues((prev) => ({ ...prev, [key]: value }))
  }, [])

  // Callback estable por zona (clave cerrada) para que MeasurementField (memo) no se re-renderice ajeno.
  const onZoneChange = useCallback(
    (key: BodyZone) => (value: number | undefined) => handleChange(key, value),
    [handleChange],
  )

  const handleSave = async () => {
    // Filtra zonas vacías o <= 0 y redondea a 0.1 cm; exige al menos una medida.
    const payload: Partial<Record<BodyZone, number>> = {}
    for (const zone of BODY_ZONES) {
      const value = values[zone.key]
      if (value !== undefined && value > 0) payload[zone.key] = Math.round(value * 10) / 10
    }
    if (Object.keys(payload).length === 0) {
      setError(t('cuerpo.medidas.errorVacio'))
      return
    }
    setError(null)
    await saveToday(payload)
  }

  const handleSaveHeight = async () => {
    const cm = heightInput
    if (cm === undefined || cm < 100 || cm > 250) {
      setHeightError(t('cuerpo.medidas.errorAltura'))
      return
    }
    setHeightError(null)
    await setJson(HEIGHT_KEY, Math.round(cm))
  }

  const latest = entries[entries.length - 1]

  return (
    <BodyLogLayout
      title={t('cuerpo.medidas.titulo')}
      subtitle={t('cuerpo.medidas.subtitulo')}
      backTo="/calculadoras"
      hasData={entries.length > 0}
      emptyMessage={entries.length === 0 ? t('cuerpo.medidas.sinDatos') : undefined}
      disclaimer={t('cuerpo.medidas.disclaimer')}
    >
      <ChartCardVariantProvider variant="minimal">
      <CalculatorSection
        title={t('cuerpo.medidas.registrarHoy')}
        meta={<InfoTip id="medidasCorporales" />}
      >
        <p className="pb-2 text-[10px] leading-relaxed text-muted">{t('cuerpo.medidas.hintMinimas')}</p>
        {(['tronco', 'brazos', 'piernas'] as const).map((group) => (
          <div key={group} className="mb-4 last:mb-0">
            <p className="mb-2 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted">
              {t(`cuerpo.grupos.${group}`)}
            </p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-3">
              {BODY_ZONES.filter((z) => z.group === group).map((zone) => (
                <MeasurementField
                  key={zone.key}
                  id={`medida-${zone.key}`}
                  label={t(`cuerpo.zonas.${zone.key}`)}
                  guideTip={t('cuerpo.medidas.comoMedir', { zona: t(`cuerpo.zonas.${zone.key}`) })}
                  guide={localizeBodyGuide('zone', zone.key, lang) ?? zone.guide}
                  value={values[zone.key]}
                  suffix="cm"
                  tag={MINIMAL_ZONES.has(zone.key) ? 'min' : 'opt'}
                  tagLabel={MINIMAL_ZONES.has(zone.key) ? t('cuerpo.medidas.minima') : t('cuerpo.medidas.opcional')}
                  onChange={onZoneChange(zone.key)}
                />
              ))}
            </div>
          </div>
        ))}
        <BodySaveButton
          today={Boolean(today)}
          labelGuardar={t('cuerpo.medidas.guardar')}
          labelActualizar={t('cuerpo.medidas.actualizar')}
          icon="plus"
          onSave={() => void handleSave()}
        />
        {error && (
          <p role="alert" className="mt-2 text-xs text-danger">
            {error}
          </p>
        )}
      </CalculatorSection>

      <CalculatorSection title={t('cuerpo.medidas.alturaSexo')}>
        <div className="mb-3">
          <SexSelector />
        </div>
        <div className="flex gap-2">
          <DecimalInput
            value={heightInput}
            onChange={(value) => {
              setHeightInput(value)
              if (heightError) setHeightError(null)
            }}
            placeholder={height ? `${height} cm` : '175'}
            ariaLabel={t('cuerpo.medidas.alturaAria')}
            className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 text-base font-semibold text-fg placeholder:font-normal placeholder:text-muted focus:border-cta focus:outline-none"
          />
          <button
            onClick={() => void handleSaveHeight()}
            className="flex h-11 shrink-0 items-center gap-1 rounded-xl border border-cta px-4 font-medium text-accent-soft transition-colors hover:bg-cta/10"
          >
            <Ruler className="size-4" aria-hidden />
            {t('cuerpo.medidas.guardarBtn')}
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">
          {t('cuerpo.medidas.alturaAyuda')}
        </p>
        {heightError && (
          <p role="alert" className="mt-2 text-xs text-danger">
            {heightError}
          </p>
        )}
      </CalculatorSection>

      {latest && <BodyRatiosCard values={latest.values} height={height} sex={sex} />}

      {latest && <MeasurementsEntriesCard entries={entries} />}

      {entries.length >= 1 && (
        <BodyMeasurementsChart entries={entries} />
      )}
      </ChartCardVariantProvider>
    </BodyLogLayout>
  )
}