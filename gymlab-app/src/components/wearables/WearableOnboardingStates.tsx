// Estados de conexión de Reloj: no disponible (web/iOS/Android), sin conectar
// y conectado sin datos todavía. Apple Watch se queda en «Pronto» (S2).
import { useTranslation } from 'react-i18next'
import type { PlatformName } from '@/platform'
import { Button } from '@/components/ui/Button'

const eyebrow = 'text-[10px] font-semibold uppercase tracking-[0.2em] text-muted'
const rowClass =
  'flex min-h-[52px] items-center justify-between gap-3 border-t border-border/40 py-2 first:border-t-0'
const titleClass = 'font-display text-[28px] font-normal leading-tight text-fg'
const bodyClass = 'mt-2 text-sm leading-relaxed text-muted'

const AppleWatchRow = () => {
  const { t } = useTranslation()
  return (
    <div className={rowClass}>
      <span className="text-sm text-fg">{t('wearables.appleWatch')}</span>
      <span className="text-[11px] text-muted">{t('wearables.soon')}</span>
    </div>
  )
}

const InfoRow = ({ title, body }: { title: string; body: string }) => (
  <li className={rowClass}>
    <div className="min-w-0">
      <p className="text-sm text-fg">{title}</p>
      <p className="mt-0.5 text-[11px] text-muted">{body}</p>
    </div>
  </li>
)

export const WearableUnavailable = ({
  platform,
  onOpenPlayStore,
}: {
  platform: PlatformName
  onOpenPlayStore: () => void
}) => {
  const { t } = useTranslation()
  const android = platform === 'android'
  return (
    <>
      <section className="pt-2">
        <p className={titleClass}>
          {android
            ? t('wearables.unavailableAndroidTitle')
            : t('wearables.unavailableWebTitle')}
        </p>
        <p className={bodyClass}>
          {android
            ? t('wearables.unavailableAndroidBody')
            : t('wearables.unavailableWebBody')}
        </p>
        {android && (
          <Button variant="primary" size="md" className="mt-4 w-full" onClick={onOpenPlayStore}>
            {t('wearables.openPlayStore')}
          </Button>
        )}
      </section>
      <section className="mt-5 border-t border-border/40 pt-2">
        <AppleWatchRow />
      </section>
    </>
  )
}

export const WearableNotConnected = ({
  onConnect,
  onOpenHealthConnect,
}: {
  onConnect: () => void
  onOpenHealthConnect: () => void
}) => {
  const { t } = useTranslation()
  return (
    <>
      <section className="pt-2">
        <p className={titleClass}>{t('wearables.connectTitle')}</p>
        <p className={bodyClass}>{t('wearables.connectBody')}</p>
        <Button variant="primary" size="md" className="mt-4 w-full" onClick={onConnect}>
          {t('wearables.connect')}
        </Button>
        {/* Si Android ya no muestra el diálogo tras varios rechazos, queda el acceso directo a Health Connect. */}
        <Button
          variant="outline"
          size="md"
          className="mt-3 w-full"
          onClick={onOpenHealthConnect}
        >
          {t('wearables.openHealthConnect')}
        </Button>
      </section>
      <section className="mt-5 border-t border-border/40 pt-4">
        <h2 className={eyebrow}>{t('wearables.howItWorks')}</h2>
        <ul className="mt-1">
          <InfoRow title={t('wearables.howStep1Title')} body={t('wearables.howStep1Body')} />
          <InfoRow title={t('wearables.howStep2Title')} body={t('wearables.howStep2Body')} />
          <InfoRow title={t('wearables.howStep3Title')} body={t('wearables.howStep3Body')} />
        </ul>
      </section>
      <section className="mt-5 border-t border-border/40 pt-2">
        <AppleWatchRow />
      </section>
    </>
  )
}

export const WearableNothingYet = ({
  onRefresh,
  onOpenHealthConnect,
}: {
  onRefresh: () => void
  onOpenHealthConnect: () => void
}) => {
  const { t } = useTranslation()
  return (
    <>
      <section className="pt-2">
        <p className={titleClass}>{t('wearables.nothingTitle')}</p>
        <p className={bodyClass}>{t('wearables.nothingBody')}</p>
        <Button variant="primary" size="md" className="mt-4 w-full" onClick={onRefresh}>
          {t('wearables.searchAgain')}
        </Button>
      </section>
      <section className="mt-5 border-t border-border/40 pt-4">
        <h2 className={eyebrow}>{t('wearables.checkThis')}</h2>
        <ul className="mt-1">
          <InfoRow title={t('wearables.check1Title')} body={t('wearables.check1Body')} />
          <InfoRow title={t('wearables.check2Title')} body={t('wearables.check2Body')} />
          <InfoRow title={t('wearables.check3Title')} body={t('wearables.check3Body')} />
        </ul>
      </section>
      <section className="mt-4 border-t border-border/40 pt-4">
        <Button variant="outline" size="md" className="w-full" onClick={onOpenHealthConnect}>
          {t('wearables.openHealthConnect')}
        </Button>
      </section>
    </>
  )
}
