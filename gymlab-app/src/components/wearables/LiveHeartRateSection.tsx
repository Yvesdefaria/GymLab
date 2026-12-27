// Sección «Pulso en vivo» al final de Reloj (mockup 09). Funciona aparte de
// Health Connect; se oculta si el teléfono no soporta Bluetooth/companion.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { I18nKey } from '@/i18n'
import { decideConnectedDevices, type LiveHeartRatePairOutcome } from '@/domain/liveHeartRate'
import { useLiveHeartRateTest } from '@/hooks/useLiveHeartRate'
import { LiveHeartRatePaired } from './LiveHeartRatePaired'
import { LiveHeartRatePairing, type LiveConnectedView } from './LiveHeartRatePairing'

type Outcome = LiveHeartRatePairOutcome | 'error'

const RESULT_KEYS: Record<Outcome, I18nKey> = {
  paired: 'wearables.liveResultPaired',
  cancelled: 'wearables.liveResultCancelled',
  notFound: 'wearables.liveResultNotFound',
  bluetoothOff: 'wearables.liveResultBluetoothOff',
  locationOff: 'wearables.liveResultLocationOff',
  permissionDenied: 'wearables.liveResultPermissionDenied',
  unsupported: 'wearables.liveResultUnsupported',
  error: 'wearables.liveResultError',
}

export const LiveHeartRateSection = () => {
  const { t } = useTranslation()
  const { snapshot, pair, listConnectedDevices, pairConnected, unpair } = useLiveHeartRateTest()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [connectedView, setConnectedView] = useState<LiveConnectedView | null>(null)
  const [busy, setBusy] = useState(false)
  // Cualquier cambio de estado (vincular, desvincular, conexión) vuelve viejo el
  // mensaje del último resultado: se limpia para no dejarlo fuera de contexto.
  useEffect(() => {
    setOutcome(null)
  }, [snapshot])
  // La lista de ya conectados solo caduca al vincular o desvincular: cerrar el diálogo
  // de permiso vuelve a publicar el estado y no debe borrarla.
  const paired = snapshot.device !== null
  useEffect(() => {
    setConnectedView(null)
  }, [paired])
  if (!snapshot.statusKnown || !snapshot.supported) return null
  const showNotFoundHelp = outcome === 'cancelled' || outcome === 'notFound'

  const runPair = async (showAll: boolean): Promise<void> => {
    const result = await pair(showAll)
    if (result) setOutcome(result.result)
  }

  const handlePair = async (showAll: boolean): Promise<void> => {
    if (busy) return
    setBusy(true)
    setConnectedView(null)
    try {
      await runPair(showAll)
    } catch {
      setOutcome('error')
    } finally {
      setBusy(false)
    }
  }

  // «Vincular dispositivo»: primero los ya conectados; un fallo, timeout o método
  // ausente cae al buscador del sistema. Permiso denegado o Bluetooth apagado se
  // muestran con los mensajes existentes y no abren la búsqueda.
  const handleFindConnected = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    setOutcome(null)
    setConnectedView(null)
    try {
      const list = await listConnectedDevices()
      if (list === null) {
        await runPair(false)
        return
      }
      if (!list.permission) {
        setOutcome('permissionDenied')
        return
      }
      if (!list.bluetoothOn) {
        setOutcome('bluetoothOff')
        return
      }
      const decision = decideConnectedDevices(list.devices)
      if (decision.kind === 'search') {
        await runPair(false)
        return
      }
      setConnectedView({ kind: decision.kind, devices: decision.devices })
    } catch {
      setOutcome('error')
    } finally {
      setBusy(false)
    }
  }

  const handlePairConnected = async (ref: string): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      const result = await pairConnected(ref)
      setConnectedView(null)
      if (result) setOutcome(result.result)
    } catch {
      setConnectedView(null)
      setOutcome('error')
    } finally {
      setBusy(false)
    }
  }

  const handleUnpair = async (): Promise<boolean> => {
    const ok = await unpair()
    if (ok) setOutcome(null)
    return ok
  }

  return (
    <section className="mt-5 border-t border-border/40 pt-4">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
        {t('wearables.liveTitle')}
      </h2>
      {outcome !== null && (
        <div role="status" aria-live="polite" className="mt-2 text-[11px] leading-relaxed text-muted">
          <p>{t(RESULT_KEYS[outcome])}</p>
          {showNotFoundHelp && (
            <p className="mt-1">
              <span className="font-medium text-fg">{t('wearables.liveNotFoundTitle')}</span>{' '}
              {t('wearables.liveNotFoundBody')}
            </p>
          )}
        </div>
      )}
      {snapshot.device === null ? (
        <LiveHeartRatePairing
          busy={busy}
          connectedView={connectedView}
          onPair={(showAll) => void handlePair(showAll)}
          onFindConnected={() => void handleFindConnected()}
          onPairConnected={(ref) => void handlePairConnected(ref)}
          onSearchAnother={() => void handlePair(false)}
        />
      ) : (
        <LiveHeartRatePaired snapshot={snapshot} onUnpair={handleUnpair} />
      )}
    </section>
  )
}
