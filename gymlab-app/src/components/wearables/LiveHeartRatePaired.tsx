// Estado vinculado de «Pulso en vivo» (mockup 09): prueba en vivo mientras la
// pantalla está visible y desvincular con confirmación (patrón ConfirmSheet).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Heart } from 'lucide-react'
import type { AppLanguage } from '@/contracts/language'
import { liveDeviceDisplayName, type LiveHeartRateSnapshot } from '@/domain/liveHeartRate'
import { formatNumber } from '@/lib/intl'
import { Button } from '@/components/ui/Button'
import { ConfirmSheet } from '@/components/ui/ConfirmSheet'

type Props = {
  snapshot: LiveHeartRateSnapshot
  onUnpair: () => Promise<boolean>
}

const rowClass =
  'flex min-h-[52px] items-center justify-between gap-3 border-t border-border/40 py-2 first:border-t-0'

export const LiveHeartRatePaired = ({ snapshot, onUnpair }: Props) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const name = liveDeviceDisplayName(
    snapshot.device?.name ?? '',
    t('wearables.liveUnnamedDevice'),
  )
  const connected = snapshot.state === 'connected' && snapshot.bpm !== null && !snapshot.stale
  const noHeartRate = snapshot.state === 'noHeartRate'
  const connecting = !noHeartRate && (snapshot.state === 'connecting' || snapshot.state === 'idle')
  const statusText = connected
    ? t('wearables.livePairedStatus', { name })
    : noHeartRate
      ? t('wearables.liveNoHeartRateStatus', { name })
      : connecting
        ? t('wearables.liveConnectingStatus', { name })
        : t('wearables.liveNoSignalStatus', { name })
  const noSignal = !connected && !connecting && !noHeartRate

  const confirmUnpair = async (): Promise<void> => {
    setBusy(true)
    setFailed(false)
    try {
      await onUnpair()
      setConfirmOpen(false)
    } catch {
      setFailed(true)
      setConfirmOpen(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <section className="pt-1">
        <p className="mt-2 flex items-baseline gap-2">
          <Heart
            className={`size-7 shrink-0 self-center fill-current ${
              noSignal || noHeartRate ? 'text-muted' : 'text-accent'
            }`}
            aria-hidden
          />
          {connected ? (
            <>
              <span className="font-display text-6xl font-light leading-none tabular-nums text-fg">
                {formatNumber(snapshot.bpm!, lang)}
              </span>
              <small className="font-body text-[15px] font-normal text-muted">
                {t('wearables.liveNow')}
              </small>
            </>
          ) : (
            <span className="font-display text-6xl font-light leading-none tabular-nums text-muted">
              —
            </span>
          )}
        </p>
        <p className="mt-2 text-[13px] text-muted">{statusText}</p>
        {noHeartRate && (
          <p className="mt-1 text-sm text-fg">{t('wearables.liveNoHeartRateTitle')}</p>
        )}
        {noSignal && (
          <p className="mt-1 text-sm text-fg">{t('wearables.liveNoSignalTitle')}</p>
        )}
      </section>

      <section className="mt-4 border-t border-border/40 pt-1">
        <ul>
          <li className={rowClass}>
            <div className="min-w-0">
              <p className="text-sm text-fg">{t('wearables.liveConnectsTitle')}</p>
              <p className="mt-0.5 text-[11px] text-muted">{t('wearables.liveConnectsBody')}</p>
            </div>
          </li>
          <li className={rowClass}>
            <div className="min-w-0">
              <p className="text-sm text-fg">{t('wearables.liveSavedTitle')}</p>
              <p className="mt-0.5 text-[11px] text-muted">{t('wearables.liveSavedBody')}</p>
            </div>
          </li>
        </ul>
      </section>

      <section className="mt-4 border-t border-border/40 pt-4">
        {noHeartRate && (
          <Button
            variant="primary"
            size="md"
            className="mb-2 w-full"
            onClick={() => void confirmUnpair()}
            disabled={busy}
          >
            {t('wearables.livePairAnother')}
          </Button>
        )}
        <Button
          variant="outline"
          size="md"
          className="w-full"
          onClick={() => setConfirmOpen(true)}
          disabled={busy}
        >
          {t('wearables.liveUnpair')}
        </Button>
        {failed && (
          <p role="alert" className="mt-2 text-[11px] text-danger">
            {t('wearables.liveUnpairError')}
          </p>
        )}
      </section>

      {confirmOpen && (
        <ConfirmSheet
          title={t('wearables.liveUnpairTitle')}
          message={t('wearables.liveUnpairMessage')}
          confirmLabel={t('wearables.liveUnpair')}
          destructive
          busy={busy}
          onConfirm={() => void confirmUnpair()}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </>
  )
}
