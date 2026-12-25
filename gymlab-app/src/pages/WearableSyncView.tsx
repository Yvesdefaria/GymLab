// Pantalla /wearables (Fase 161 T5): Reloj con datos de Health Connect, estados
// honestos y acciones que respetan solo lectura desde el hook useWearables.
import { useTranslation } from 'react-i18next'
import { platformName } from '@/platform'
import { useWearablesOverview } from '@/hooks/useWearables'
import { AppHeader } from '@/components/layout/AppHeader'
import { BackLink } from '@/components/ui/BackLink'
import { WearableOverviewHero } from '@/components/wearables/WearableOverviewHero'
import { WearableTodaySection } from '@/components/wearables/WearableTodaySection'
import { WearableWatchOnlySection } from '@/components/wearables/WearableWatchOnlySection'
import { WearableOriginSection } from '@/components/wearables/WearableOriginSection'
import { LiveHeartRateSection } from '@/components/wearables/LiveHeartRateSection'
import {
  WearableLoading,
  WearableMissingPermissions,
  WearableSyncError,
} from '@/components/wearables/WearableStates'
import {
  WearableNotConnected,
  WearableNothingYet,
  WearableUnavailable,
} from '@/components/wearables/WearableOnboardingStates'

export const WearableSyncView = () => {
  const { t } = useTranslation()
  const platform = platformName()
  const {
    status,
    statusKnown,
    loading,
    readOnly,
    permissions,
    outcomes,
    latestSession,
    lastSleep,
    restingHeartRate,
    unmatchedWatchSessions,
    sourceLabel,
    lastUpdatedAt,
    connect,
    refresh,
    openHealthConnectSettings,
    openPlayStore,
  } = useWearablesOverview()

  const hasAnyData = Boolean(
    latestSession ||
      lastSleep ||
      restingHeartRate ||
      unmatchedWatchSessions.length > 0,
  )
  const hasSyncError =
    outcomes !== null && Object.values(outcomes).some((outcome) => outcome === 'error')
  const showLoading = loading || (!statusKnown && !readOnly)
  // Sin resultado todavía no se puede afirmar el estado; en solo lectura se
  // muestran los datos guardados sin intentar escribir.
  const effectiveStatus = statusKnown
    ? status
    : readOnly && hasAnyData
      ? 'connected'
      : status
  const showMissing = statusKnown && effectiveStatus === 'partial'

  return (
    <div>
      <AppHeader title={t('wearables.title')} />
      <div className="mx-auto w-full max-w-md px-4 pb-20 pt-2">
        <BackLink to="/mas" label={t('mas.titulo')} />
        {showLoading ? (
          <WearableLoading />
        ) : (
          <div className="space-y-5">
            {hasSyncError && <WearableSyncError onRetry={() => void refresh()} />}

            {effectiveStatus === 'unavailable' ? (
              <WearableUnavailable
                platform={platform}
                onOpenPlayStore={() => void openPlayStore()}
              />
            ) : effectiveStatus === 'notConnected' ? (
              <WearableNotConnected
                onConnect={() => void connect()}
                onOpenHealthConnect={() => void openHealthConnectSettings()}
              />
            ) : !hasAnyData ? (
              <>
                <WearableNothingYet
                  onRefresh={() => void refresh()}
                  onOpenHealthConnect={() => void openHealthConnectSettings()}
                />
                {showMissing && (
                  <WearableMissingPermissions
                    permissions={permissions}
                    onGrant={() => void connect()}
                    onOpenHealthConnect={() => void openHealthConnectSettings()}
                    showOpen={false}
                  />
                )}
              </>
            ) : (
              <>
                <WearableOverviewHero
                  latestSession={latestSession}
                  lastSleep={lastSleep}
                  restingHeartRate={restingHeartRate}
                  unmatchedWatchSessions={unmatchedWatchSessions}
                />
                {showMissing && (
                  <WearableMissingPermissions
                    permissions={permissions}
                    onGrant={() => void connect()}
                    onOpenHealthConnect={() => void openHealthConnectSettings()}
                  />
                )}
                <WearableTodaySection
                  lastSleep={lastSleep}
                  restingHeartRate={restingHeartRate}
                />
                <WearableWatchOnlySection sessions={unmatchedWatchSessions} />
                <WearableOriginSection
                  sourceLabel={sourceLabel}
                  lastUpdatedAt={lastUpdatedAt}
                  onOpenPermissions={() => void openHealthConnectSettings()}
                />
              </>
            )}
          </div>
        )}
        <LiveHeartRateSection />
      </div>
    </div>
  )
}
