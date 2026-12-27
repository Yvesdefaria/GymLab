// Estado sin vincular de «Pulso en vivo» (mockup 09): instrucciones honestas antes
// de vincular y botón para abrir el buscador del sistema con o sin filtro 0x180D.
// T9b: al tocar «Vincular dispositivo» primero se ofrecen los dispositivos que ya
// tienen conexión abierta en el teléfono (comparten pulso o no se pudo comprobar);
// si ninguno lo comparte se dice con su nombre sin abrir una búsqueda vacía.
import { useTranslation } from 'react-i18next'
import {
  joinLiveDeviceNames,
  liveDeviceDisplayName,
  type LiveConnectedDevice,
} from '@/domain/liveHeartRate'
import { Button } from '@/components/ui/Button'

export type LiveConnectedView = {
  kind: 'offer' | 'noneShare'
  devices: LiveConnectedDevice[]
}

type Props = {
  busy: boolean
  connectedView: LiveConnectedView | null
  onPair: (showAll: boolean) => void
  onFindConnected: () => void
  onPairConnected: (ref: string) => void
  onSearchAnother: () => void
}

const rowClass =
  'border-t border-border/40 py-2.5 first:border-t-0'

const connectedRowClass =
  'flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border bg-bg px-3.5 py-2 text-left text-sm text-fg transition-colors hover:border-cta hover:text-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta disabled:pointer-events-none disabled:opacity-50'

export const LiveHeartRatePairing = ({
  busy,
  connectedView,
  onPair,
  onFindConnected,
  onPairConnected,
  onSearchAnother,
}: Props) => {
  const { t } = useTranslation()
  const unnamed = t('wearables.liveUnnamedDevice')
  const names =
    connectedView?.kind === 'noneShare'
      ? connectedView.devices.map((device) => liveDeviceDisplayName(device.name, unnamed))
      : []
  const joinedNames = joinLiveDeviceNames(names, t('wearables.liveNamesAnd'))

  return (
    <>
      {connectedView !== null ? (
        connectedView.kind === 'offer' ? (
          <section className="pt-1">
            <h3 id="live-connected-title" className="mb-2 text-sm text-fg">
              {t('wearables.liveConnectedTitle')}
            </h3>
            <ul aria-labelledby="live-connected-title" className="space-y-2">
              {connectedView.devices.map((device) => (
                <li key={device.ref}>
                  <button
                    type="button"
                    onClick={() => onPairConnected(device.ref)}
                    disabled={busy}
                    className={connectedRowClass}
                  >
                    <span className="min-w-0 break-words">
                      {liveDeviceDisplayName(device.name, unnamed)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              size="md"
              className="mt-3 w-full"
              onClick={onSearchAnother}
              disabled={busy}
            >
              {t('wearables.liveSearchAnother')}
            </Button>
          </section>
        ) : (
          <section className="pt-1">
            <p role="status" aria-live="polite" className="mt-1 text-sm leading-relaxed text-fg">
              {t('wearables.liveConnectedNoneShare', {
                count: names.length,
                name: names[0] ?? '',
                names: joinedNames,
              })}
            </p>
            <Button
              variant="outline"
              size="md"
              className="mt-3 w-full"
              onClick={onSearchAnother}
              disabled={busy}
            >
              {t('wearables.liveSearchAnother')}
            </Button>
          </section>
        )
      ) : (
        <section className="pt-1">
          <p className="mt-1 font-display text-[26px] font-normal leading-tight text-fg">
            {t('wearables.liveHeadline')}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted">{t('wearables.liveBody')}</p>
          <Button
            variant="primary"
            size="md"
            className="mt-4 w-full"
            onClick={onFindConnected}
            disabled={busy}
          >
            {t('wearables.livePair')}
          </Button>
        </section>
      )}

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
