// F150 U7 T2 (S2–S6, S12): hoja del vínculo sobre «Más». Es tonta: todo el estado y
// las acciones salen de useLegacyLink(). Muestra la propuesta (cuenta vacía o con
// datos), la espera al sondear, el bloqueo al guardar y los fallos con reintento.
// Tocar fuera no cierra; Atrás/Escape equivalen a «Ahora no» cuando hay decisión.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss'
import { useLegacyLinkOptional } from '@/hooks/legacyLinkContext'
import { useExportMyData } from '@/hooks/useExportMyData'
import { useLinkCopyReady } from '@/i18n/useLinkCopyReady'
import type { LegacyLinkView } from '@/data/legacyLink/view'
import type { AppLanguage } from '@/contracts/language'
import { formatGroupedNumber } from '@/lib/intl'

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

const PANEL_CLASS =
  'w-full max-w-md rounded-t-3xl border-t border-gold/25 bg-bg px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 shadow-[0_-24px_60px_rgba(0,0,0,0.6)] focus:outline-none'
const LINK_BUTTON =
  'inline-flex min-h-[44px] w-full items-center justify-center rounded-lg px-2 text-[15px] font-medium text-accent-soft disabled:opacity-50'

type Mode = 'probing' | 'empty' | 'hasData' | 'working' | 'downloading' | 'error'

const modeOf = (view: LegacyLinkView, submitting: boolean, decisionError: string | null): Mode | null => {
  if (decisionError !== null) return 'error'
  if (submitting) return 'working'
  switch (view.status) {
    case 'undecided':
    case 'probing':
      return 'probing'
    case 'needs_decision':
      return view.server?.hasData ? 'hasData' : 'empty'
    case 'working':
      return 'working'
    case 'downloading':
      return 'downloading'
    case 'failed':
      return 'error'
    default:
      return null
  }
}

export const LegacyLinkSheet = () => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const link = useLegacyLinkOptional()
  const { exportMyData } = useExportMyData()
  const ready = useLinkCopyReady()
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const [choice, setChoice] = useState<'merge' | 'accountOnly'>('merge')
  const [submitting, setSubmitting] = useState(false)
  const [decisionError, setDecisionError] = useState<string | null>(null)
  const accountId = link?.view.accountId ?? null

  useEffect(() => {
    setChoice('merge')
    setSubmitting(false)
    setDecisionError(null)
  }, [accountId])

  const view = link?.view ?? null
  const mode = view ? modeOf(view, submitting, decisionError) : null
  const dismissable = mode !== null && mode !== 'working' && mode !== 'downloading'
  const busy = (link?.busy ?? false) || submitting

  const handleCancel = () => {
    if (busy || !link) return
    void link.actions.cancel()
  }

  // Atrás/Escape: «Ahora no» cuando hay decisión o fallo; en las fases que guardan
  // se consume sin cerrar (el motor sigue y se reanuda si se cierra la app).
  useOverlayDismiss(() => {
    if (dismissable) handleCancel()
  }, mode !== null)

  useEffect(() => {
    if (mode === null) return
    const panel = panelRef.current
    const previous = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusable = panel?.querySelector<HTMLElement>(FOCUSABLE)
    ;(focusable ?? panel)?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !panel) return
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (nodes.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previous?.focus()
    }
  }, [mode])

  if (!link || !view || !ready || mode === null) return null

  const countParams = (value: number) => ({
    count: value,
    formatted: formatGroupedNumber(value, lang),
  })
  const parts: string[] = []
  if (view.phone.workouts > 0) parts.push(t('vinculo.sheet.countWorkouts', countParams(view.phone.workouts)))
  if (view.phone.customRoutines > 0) {
    parts.push(t('vinculo.sheet.countRoutines', countParams(view.phone.customRoutines)))
  }
  if (view.phone.bodyWeightDays > 0) {
    parts.push(t('vinculo.sheet.countWeight', countParams(view.phone.bodyWeightDays)))
  }
  if (view.phone.mealEntries > 0) {
    parts.push(t('vinculo.sheet.countMeals', countParams(view.phone.mealEntries)))
  }
  const joined =
    parts.length === 0
      ? ''
      : parts.length === 1
        ? parts[0]
        : t('vinculo.sheet.listJoin', { head: parts.slice(0, -1).join(', '), last: parts[parts.length - 1] })
  const phoneCountsLine = joined === '' ? '' : t('vinculo.sheet.countsLine', { list: joined })
  const emptyBody = [phoneCountsLine, view.phone.photos > 0 ? t('vinculo.sheet.photosStay') : '']
    .filter((part) => part !== '')
    .join(' ')

  const handleChoose = async (decision: 'save' | 'merge' | 'accountOnly') => {
    if (busy) return
    setSubmitting(true)
    setDecisionError(null)
    const result = await link.actions.choose(decision)
    if (!result.ok) {
      setSubmitting(false)
      setDecisionError(result.errorCode ?? 'server')
    }
  }

  const handleRetry = () => {
    if (busy) return
    if (decisionError === 'offline_decision') {
      setDecisionError(null)
      void link.actions.probeNow()
      return
    }
    setDecisionError(null)
    void link.actions.retry()
  }

  let title = ''
  let body = ''
  let content: ReactNode = null

  if (mode === 'probing') {
    title = t('vinculo.sheet.probingTitle')
    body = t('vinculo.sheet.probingBody')
    content = (
      <div role="status" className="mt-4 flex items-center gap-2 text-[13px] text-muted">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        <span>{body}</span>
      </div>
    )
  } else if (mode === 'empty') {
    title = t('vinculo.sheet.emptyTitle')
    content = (
      <>
        {emptyBody !== '' && <p className="mt-2.5 text-sm leading-relaxed text-muted">{emptyBody}</p>}
        <div className="mt-5 grid gap-1">
          <Button
            variant="primary"
            size="md"
            className="w-full"
            disabled={busy}
            onClick={() => void handleChoose('save')}
          >
            {t('vinculo.sheet.saveCta')}
          </Button>
          <button type="button" className={LINK_BUTTON} disabled={busy} onClick={handleCancel}>
            {t('vinculo.sheet.nowCta')}
          </button>
        </div>
      </>
    )
  } else if (mode === 'hasData') {
    title = t('vinculo.sheet.hasDataTitle')
    const accountText = t(
      'vinculo.sheet.accountWorkouts',
      countParams(view.serverCounts?.workouts ?? 0),
    )
    const phoneText = t('vinculo.sheet.phoneWorkouts', countParams(view.phone.workouts))
    body = t('vinculo.sheet.hasDataBody', { account: accountText, phone: phoneText })
    const radioClass =
      'mt-0.5 size-5 shrink-0 appearance-none rounded-full border-[1.5px] border-muted checked:border-[6px] checked:border-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold'
    content = (
      <>
        <p className="mt-2.5 text-sm leading-relaxed text-muted">{body}</p>
        <div role="radiogroup" aria-label={t('vinculo.sheet.optionsAria')} className="mt-3">
          <label className="flex cursor-pointer items-start gap-3 border-t border-border/60 py-4">
            <input
              type="radio"
              name="legacy-link-choice"
              value="merge"
              className={radioClass}
              checked={choice === 'merge'}
              disabled={busy}
              onChange={() => setChoice('merge')}
            />
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-fg">
                {t('vinculo.sheet.mergeOption')}
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-muted">
                {t('vinculo.sheet.mergeOptionDesc')}
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 border-t border-border/60 py-4">
            <input
              type="radio"
              name="legacy-link-choice"
              value="accountOnly"
              className={radioClass}
              checked={choice === 'accountOnly'}
              disabled={busy}
              onChange={() => setChoice('accountOnly')}
            />
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-fg">
                {t('vinculo.sheet.accountOnlyOption')}
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-muted">
                {t('vinculo.sheet.accountOnlyOptionDesc')}
              </span>
            </span>
          </label>
        </div>
        <div className="mt-5 grid gap-1">
          <Button
            variant="primary"
            size="md"
            className="w-full"
            disabled={busy}
            onClick={() => void handleChoose(choice)}
          >
            {t('vinculo.sheet.continueCta')}
          </Button>
          <button type="button" className={LINK_BUTTON} disabled={busy} onClick={handleCancel}>
            {t('vinculo.sheet.nowCta')}
          </button>
        </div>
      </>
    )
  } else if (mode === 'working' || mode === 'downloading') {
    title = mode === 'downloading' ? t('vinculo.sheet.downloadingTitle') : t('vinculo.sheet.workingTitle')
    body = mode === 'downloading' ? t('vinculo.sheet.downloadingBody') : t('vinculo.sheet.workingBody')
    content = (
      <div role="status" className="mt-4 flex items-center gap-2 text-[13px] text-muted">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        <span>{body}</span>
      </div>
    )
  } else {
    // Fallo: se explica qué pasó y se ofrece reintentar (y exportar si la unión falló).
    const code = decisionError ?? view.error?.code ?? 'server'
    const failedFrom = view.error?.failedFrom ?? null
    let exportable = false
    if (decisionError === 'offline_decision') {
      title = t('vinculo.sheet.offlineTitle')
      body = t('vinculo.sheet.offlineDecisionBody')
    } else if (code === 'copy_failed') {
      title = t('vinculo.sheet.copyFailedTitle')
      body = t('vinculo.sheet.copyFailedBody')
    } else if (code === 'merge_failed' || code === 'verify_failed') {
      title = t('vinculo.sheet.mergeFailedTitle')
      body = t('vinculo.sheet.mergeFailedBody')
      exportable = true
    } else if (code === 'offline') {
      title = t('vinculo.sheet.offlineTitle')
      body = t('vinculo.sheet.offlineBody')
    } else if (code === 'needs_reauth') {
      title = t('vinculo.sheet.reauthTitle')
      body = t('vinculo.sheet.reauthBody')
    } else {
      title = t('vinculo.sheet.serverTitle')
      body = t('vinculo.sheet.serverBody')
      void failedFrom
    }
    content = (
      <>
        <p className="mt-2.5 text-sm leading-relaxed text-muted">{body}</p>
        <div className="mt-5 grid gap-2">
          <Button variant="primary" size="md" className="w-full" disabled={busy} onClick={handleRetry}>
            {t('vinculo.sheet.retryCta')}
          </Button>
          {exportable && (
            <Button
              variant="outline"
              size="md"
              className="w-full"
              disabled={busy}
              onClick={() => void exportMyData().catch(() => {})}
            >
              {t('legacy.cta.exportData')}
            </Button>
          )}
          <button type="button" className={LINK_BUTTON} disabled={busy} onClick={handleCancel}>
            {t('vinculo.sheet.nowCta')}
          </button>
        </div>
      </>
    )
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60">
      {/* Tocar fuera no cierra la hoja (S4). */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={PANEL_CLASS}
      >
        <h2 id={titleId} className="font-display text-2xl font-normal leading-tight text-fg">
          {title}
        </h2>
        {content}
      </div>
    </div>
  )
}
