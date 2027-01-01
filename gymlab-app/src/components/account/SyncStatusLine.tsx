// F150 U6 (S5–S7, diseño §4.7): línea de estado de sincronización dentro del
// bloque de cuenta de «Más», según el boceto 01. El estado sale de syncState y la
// outbox por liveQuery (useSyncStatus); nunca se muestra durante un entreno activo
// (salvo el aviso de un pedido manual diferido) ni duplica el aviso de sesión
// caducada. El cambio de estado se anuncia con role="status" solo con el titular:
// «hace N min» queda fuera de la región viva y no se repite cada minuto.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { AppLanguage } from '@/contracts/language'
import type { SyncStatusView } from '@/domain/syncStatus'
import { useExportMyData } from '@/hooks/useExportMyData'
import { useSyncStatus } from '@/hooks/useSyncStatus'
import { useLegacyLinkOptional } from '@/hooks/legacyLinkContext'
import { useLinkCopyReady } from '@/i18n/useLinkCopyReady'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { formatDate, formatGroupedNumber } from '@/lib/intl'

const linkButton =
  'inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-1 text-[13px] font-medium text-accent-soft'
const ghostButton =
  'inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-border px-3.5 text-[13px] font-medium text-fg'
const messageClass = 'pb-2.5 text-[13px] leading-relaxed text-muted'

const dotFor = (view: SyncStatusView): string => {
  switch (view.kind) {
    case 'synced':
      return 'bg-success'
    case 'syncing':
      return 'bg-gold'
    case 'error':
    case 'failed':
      return 'bg-warning'
    default:
      return 'border border-muted'
  }
}

export const SyncStatusLine = () => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const { view, syncNow, retryFailed } = useSyncStatus()
  const { exportMyData } = useExportMyData()
  const link = useLegacyLinkOptional()
  const linkReady = useLinkCopyReady()
  const activeWorkout = useActiveWorkoutStore((state) => state.startedAt !== null)

  // S10/S11 (F150 U7): primera subida con progreso real y primera descarga mandan
  // sobre el estado normal. Nunca durante un entreno activo.
  const linkView = link?.view ?? null
  const progress = linkView?.progress ?? null
  const uploading = !activeWorkout && progress !== null && progress.total > 0 && progress.active
  const downloading = !activeWorkout && linkView?.downloading === true

  if (uploading && progress && linkReady) {
    const pct = Math.min(100, Math.max(0, Math.round((progress.uploaded / progress.total) * 100)))
    return (
      <section
        data-testid="sync-status-line"
        aria-label={t('cuenta.sync.aria')}
        className="mt-3 border-t border-border/40 pt-1"
      >
        <div className="flex min-h-[52px] items-center justify-between gap-3">
          <p className="flex min-w-0 items-start text-[13px] leading-snug text-fg">
            <span
              aria-hidden="true"
              className="mr-2 mt-1 inline-block size-2 shrink-0 rounded-full bg-gold"
            />
            <span className="min-w-0">
              <span role="status" aria-live="polite" className="block">
                {t('vinculo.progress.uploading')}
              </span>
              <span data-testid="link-upload-count" className="block text-[12px] text-muted">
                {t('vinculo.progress.count', {
                  uploaded: formatGroupedNumber(progress.uploaded, lang),
                  total: formatGroupedNumber(progress.total, lang),
                })}
              </span>
            </span>
          </p>
        </div>
        <div
          role="progressbar"
          aria-label={t('vinculo.progress.uploadingAria')}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.uploaded}
          className="mb-3 h-[4px] overflow-hidden rounded bg-border"
        >
          <div className="h-full bg-gold" style={{ width: `${pct}%` }} />
        </div>
      </section>
    )
  }

  if (downloading && linkReady) {
    return (
      <section
        data-testid="sync-status-line"
        aria-label={t('cuenta.sync.aria')}
        className="mt-3 border-t border-border/40 pt-1"
      >
        <div className="flex min-h-[52px] items-center gap-3">
          <p className="flex min-w-0 items-center text-[13px] leading-snug text-fg">
            <span
              aria-hidden="true"
              className="mr-2 inline-block size-2 shrink-0 rounded-full bg-gold"
            />
            <span role="status" aria-live="polite">
              {t('vinculo.progress.downloading')}
            </span>
          </p>
        </div>
      </section>
    )
  }

  if (!view) return null

  if (view.kind === 'workout_deferred') {
    return (
      <section
        data-testid="sync-status-line"
        aria-label={t('cuenta.sync.aria')}
        className="mt-3 border-t border-border/40 pt-2"
      >
        <p role="status" className="text-[13px] leading-relaxed text-muted">
          {t('cuenta.sync.deferredWorkout')}
        </p>
      </section>
    )
  }

  const relativeText = (): string => {
    const relative = view.relative
    if (!relative || relative.unit === 'now') return t('cuenta.sync.relativeNow')
    if (relative.unit === 'minutes') {
      return t('cuenta.sync.relativeMinutes', { count: relative.count })
    }
    if (relative.unit === 'hours') {
      return t('cuenta.sync.relativeHours', { count: relative.count })
    }
    return t('cuenta.sync.relativeDays', { count: relative.count })
  }

  const lastSeenText = (): string | null => {
    const lastSeen = view.lastSeen
    if (!lastSeen) return null
    const time = formatDate(lastSeen.iso, lang, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    if (lastSeen.day === 'today') return t('cuenta.sync.lastSeenToday', { time })
    if (lastSeen.day === 'yesterday') return t('cuenta.sync.lastSeenYesterday', { time })
    const date = formatDate(lastSeen.iso, lang, { day: 'numeric', month: 'short' })
    return t('cuenta.sync.lastSeenEarlier', { date, time })
  }

  const countsSaved = view.pendingCount > 0 ? t('cuenta.sync.savedCount', { count: view.pendingCount }) : ''
  const errorMessage = [countsSaved, lastSeenText() ?? ''].filter(Boolean).join(' ')

  let headline: ReactNode
  let message: ReactNode = null
  let headerAction: ReactNode = null
  let actions: ReactNode = null

  switch (view.kind) {
    case 'synced':
      headline = (
        <>
          <span role="status" aria-live="polite">
            {t('cuenta.sync.synced')}
          </span>{' '}
          <span>{relativeText()}</span>
        </>
      )
      headerAction = (
        <button type="button" className={linkButton} onClick={syncNow}>
          {t('cuenta.sync.syncNow')}
        </button>
      )
      break
    case 'syncing':
      headline = (
        <span role="status" aria-live="polite">
          {t('cuenta.sync.syncing')}
        </span>
      )
      break
    case 'offline':
      headline = (
        <span role="status" aria-live="polite">
          {t('cuenta.sync.offline')}
        </span>
      )
      if (view.pendingCount > 0) {
        message = (
          <p className={messageClass}>
            {t('cuenta.sync.offlineChanges', { count: view.pendingCount })}
          </p>
        )
      }
      break
    case 'error':
      headline = (
        <span role="status" aria-live="polite">
          {t('cuenta.sync.error')}
        </span>
      )
      if (view.quotaExceeded) {
        message = (
          <p className={messageClass}>
            {view.pendingCount > 0
              ? t('cuenta.sync.quota', { count: view.pendingCount })
              : t('cuenta.sync.quotaEmpty')}
          </p>
        )
        actions = (
          <>
            <button type="button" className={ghostButton} onClick={() => void exportMyData()}>
              {t('legacy.cta.exportData')}
            </button>
            <button type="button" className={ghostButton} onClick={retryFailed}>
              {t('legacy.cta.retry')}
            </button>
          </>
        )
      } else {
        if (errorMessage !== '') message = <p className={messageClass}>{errorMessage}</p>
        headerAction = (
          <button type="button" className={linkButton} onClick={retryFailed}>
            {t('legacy.cta.retry')}
          </button>
        )
      }
      break
    case 'failed':
      headline = (
        <span role="status" aria-live="polite">
          {t('cuenta.sync.failed', { count: view.failedCount })}
        </span>
      )
      message = <p className={messageClass}>{t('cuenta.sync.failedBody', { count: view.failedCount })}</p>
      actions = (
        <>
          <button type="button" className={ghostButton} onClick={() => void exportMyData()}>
            {t('legacy.cta.exportData')}
          </button>
          <button type="button" className={ghostButton} onClick={retryFailed}>
            {t('legacy.cta.retry')}
          </button>
        </>
      )
      break
    default: {
      // 'never' y 'pending': todavía no hubo un ciclo completo o quedan cambios en cola.
      const never = view.kind === 'never'
      headline = (
        <span role="status" aria-live="polite">
          {never ? t('cuenta.sync.never') : t('cuenta.sync.pendingHeadline')}
        </span>
      )
      if (view.pendingCount > 0) {
        message = (
          <p className={messageClass}>
            {t('cuenta.sync.pendingMessage', { count: view.pendingCount })}
          </p>
        )
      }
      headerAction = (
        <button type="button" className={linkButton} onClick={syncNow}>
          {t('cuenta.sync.syncNow')}
        </button>
      )
      break
    }
  }

  return (
    <section
      data-testid="sync-status-line"
      aria-label={t('cuenta.sync.aria')}
      className="mt-3 border-t border-border/40 pt-1"
    >
      <div className="flex min-h-[52px] items-center justify-between gap-3">
        <p className="flex min-w-0 items-center text-[13px] leading-snug text-fg">
          <span
            aria-hidden="true"
            className={`mr-2 inline-block size-2 shrink-0 rounded-full ${dotFor(view)}`}
          />
          {/* Un solo hijo: el flex no debe comerse los espacios del titular. */}
          <span className="min-w-0">{headline}</span>
        </p>
        {headerAction}
      </div>
      {view.kind === 'syncing' && (
        <div
          role="progressbar"
          aria-label={t('cuenta.sync.syncing')}
          className="mb-3 mt-0.5 h-[3px] overflow-hidden rounded bg-border"
        >
          {/* Sin porcentaje: el motor no sabe cuánto falta. */}
          <div className="h-full w-full animate-pulse bg-gold motion-reduce:animate-none" />
        </div>
      )}
      {message}
      {actions && <div className="flex gap-2.5 pb-1">{actions}</div>}
    </section>
  )
}
