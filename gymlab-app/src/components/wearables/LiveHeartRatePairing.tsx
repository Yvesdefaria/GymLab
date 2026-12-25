// Estado sin vincular de «Pulso en vivo» (mockup 09): instrucciones honestas antes
// de vincular y botón para abrir el buscador del sistema con o sin filtro 0x180D.
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'

type Props = {
  busy: boolean
  onPair: (showAll: boolean) => void
}

const rowClass =
  'border-t border-border/40 py-2.5 first:border-t-0'

export const LiveHeartRatePairing = ({ busy, onPair }: Props) => {
  const { t } = useTranslation()
  return (
    <>
      <section className="pt-1">
        <p className="mt-1 font-display text-[26px] font-normal leading-tight text-fg">
          {t('wearables.liveHeadline')}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted">{t('wearables.liveBody')}</p>
        <Button
          variant="primary"
          size="md"
          className="mt-4 w-full"
          onClick={() => onPair(false)}
          disabled={busy}
        >
          {t('wearables.livePair')}
        </Button>
      </section>

      <section className="mt-5 border-t border-border/40 pt-4">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
          {t('wearables.liveBeforeTitle')}
        </h3>
        <ul className="mt-1">
          <li className={rowClass}>
            <p className="text-sm text-fg">{t('wearables.liveBeforeShareTitle')}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              {t('wearables.liveBeforeShareBody')}
            </p>
          </li>
          <li className={rowClass}>
            <p className="text-sm text-fg">{t('wearables.liveBeforeBluetoothTitle')}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              {t('wearables.liveBeforeBluetoothBody')}
            </p>
          </li>
        </ul>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          {t('wearables.liveBeforeHint')}
        </p>
      </section>

      <section className="mt-4 border-t border-border/40 pt-4">
        <Button
          variant="outline"
          size="md"
          className="w-full"
          onClick={() => onPair(true)}
          disabled={busy}
        >
          {t('wearables.liveShowAll')}
        </Button>
      </section>
    </>
  )
}
