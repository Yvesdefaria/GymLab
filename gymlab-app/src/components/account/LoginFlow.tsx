// F148.4 T2/T5 (S3, S4, S6, S10): flujo real de inicio de sesión por correo.
// Primero intenta entrar a una cuenta existente (createIfMissing:false); si el
// proveedor dice que no existe, avisa con el texto de S3 antes de crear la cuenta.
// El mismo correo trae un código de 6 dígitos y un enlace como alternativa; el código
// se verifica con verifyEmailCode (verifyOtp type email).
// Google y Apple quedan visibles pero deshabilitados hasta configurar el proveedor.
import { useLegacyWindow } from '@/hooks/legacyWindowContext'
import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { useAuth } from '@/hooks/authContext'
import {
  AuthError,
  EMAIL_CODE_LENGTH,
  isValidEmailCode,
  MAGIC_LINK_COOLDOWN_SECONDS,
  normalizeEmail,
  normalizeEmailCode,
  type AuthErrorCode,
  type SendMagicLinkOptions,
} from '@/domain/auth'

type Step =
  | { kind: 'email' }
  | { kind: 'confirm-new'; email: string }
  | { kind: 'sent'; email: string; allowCreate: boolean }

type LoginErrorKey =
  | 'legacy.login.errors.rateLimit'
  | 'legacy.login.errors.invalidEmail'
  | 'legacy.login.errors.invalidCode'
  | 'legacy.login.errors.codeExpired'
  | 'legacy.login.errors.network'
  | 'legacy.login.errors.notConfigured'
  | 'legacy.login.errors.server'
  | 'legacy.login.errors.unknown'

const ERROR_KEYS: Record<AuthErrorCode, LoginErrorKey> = {
  'rate-limit': 'legacy.login.errors.rateLimit',
  'invalid-email': 'legacy.login.errors.invalidEmail',
  'invalid-code': 'legacy.login.errors.invalidCode',
  'code-expired': 'legacy.login.errors.codeExpired',
  network: 'legacy.login.errors.network',
  'not-configured': 'legacy.login.errors.notConfigured',
  server: 'legacy.login.errors.server',
  unknown: 'legacy.login.errors.unknown',
  cancelled: 'legacy.login.errors.unknown',
  // No se muestra como error: el flujo lo convierte en el aviso de cuenta nueva (S3).
  'user-not-found': 'legacy.login.errors.unknown',
}

const codeOf = (error: unknown): string => {
  if (typeof error !== 'object' || error === null) return ''
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : ''
}

const errorKeyFor = (error: unknown): LoginErrorKey => {
  if (error instanceof AuthError) return ERROR_KEYS[error.code]
  const code = codeOf(error)
  return code && code in ERROR_KEYS ? ERROR_KEYS[code as AuthErrorCode] : ERROR_KEYS.unknown
}

const isUserNotFound = (error: unknown): boolean => {
  if (error instanceof AuthError) return error.code === 'user-not-found'
  return codeOf(error) === 'user-not-found'
}

const providerButtonClass =
  'flex min-h-[48px] w-full items-center justify-center rounded-xl border border-border bg-bg-elevated px-4 text-sm font-medium text-fg disabled:opacity-50'

const secondaryTextButtonClass =
  'inline-flex min-h-[44px] w-full items-center justify-center text-xs font-medium text-accent-soft underline-offset-2 hover:underline disabled:opacity-50'

export const LoginFlow = () => {
  const { t } = useTranslation()
  const { configured, linkError, sendMagicLink, verifyEmailCode } = useAuth()
  const [step, setStep] = useState<Step>({ kind: 'email' })
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const verifyingRef = useRef(false)
  const [errorKey, setErrorKey] = useState<LoginErrorKey | null>(null)
  const legacyWindow = useLegacyWindow()
  const showError = (error: unknown) => {
    const key = errorKeyFor(error)
    setErrorKey(key)
    // F148.7 (Q5): desde el día 91, no poder conectar activa los 7 días de gracia.
    if (key === ERROR_KEYS.network) legacyWindow?.reportServerFailure()
  }
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null)
  const [clock, setClock] = useState(() => Date.now())

  useEffect(() => {
    if (cooldownUntil === null) return
    const timer = window.setInterval(() => {
      const now = Date.now()
      setClock(now)
      if (now >= cooldownUntil) setCooldownUntil(null)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldownUntil])

  const remaining =
    cooldownUntil === null ? 0 : Math.max(0, Math.ceil((cooldownUntil - clock) / 1000))

  const startCooldown = () => {
    const now = Date.now()
    setClock(now)
    setCooldownUntil(now + MAGIC_LINK_COOLDOWN_SECONDS * 1000)
  }

  const send = async (targetEmail: string, options: SendMagicLinkOptions) => {
    setBusy(true)
    setErrorKey(null)
    try {
      await sendMagicLink(targetEmail, options)
      setCode('')
      setStep({ kind: 'sent', email: targetEmail, allowCreate: options.createIfMissing === true })
      startCooldown()
    } catch (error) {
      showError(error)
    } finally {
      setBusy(false)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!configured || busy) return
    const target = normalizeEmail(email)
    setBusy(true)
    setErrorKey(null)
    try {
      await sendMagicLink(target, { createIfMissing: false })
      setCode('')
      setStep({ kind: 'sent', email: target, allowCreate: false })
      startCooldown()
    } catch (error) {
      if (isUserNotFound(error)) {
        setStep({ kind: 'confirm-new', email: target })
      } else {
        showError(error)
        if (error instanceof AuthError && error.code === 'rate-limit') startCooldown()
      }
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmNew = () => {
    if (step.kind !== 'confirm-new' || busy) return
    void send(step.email, { createIfMissing: true })
  }

  const handleResend = () => {
    if (step.kind !== 'sent' || busy || verifying || remaining > 0) return
    void send(step.email, { createIfMissing: step.allowCreate })
  }

  const verify = async (targetCode: string) => {
    if (step.kind !== 'sent' || busy || verifyingRef.current) return
    if (!configured || !isValidEmailCode(targetCode)) return
    verifyingRef.current = true
    setVerifying(true)
    setErrorKey(null)
    try {
      await verifyEmailCode(step.email, targetCode)
      setCode('')
    } catch (error) {
      showError(error)
      if (error instanceof AuthError && error.code === 'rate-limit') startCooldown()
    } finally {
      verifyingRef.current = false
      setVerifying(false)
    }
  }

  const handleCodeChange = (raw: string) => {
    const next = normalizeEmailCode(raw)
    setCode(next)
    setErrorKey(null)
    if (isValidEmailCode(next)) void verify(next)
  }

  const handleCodePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData?.getData('text') ?? ''
    if (!pasted) return
    event.preventDefault()
    handleCodeChange(pasted)
  }

  const backToEmail = () => {
    setErrorKey(null)
    setCode('')
    setStep({ kind: 'email' })
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="space-y-2">
        <button type="button" disabled className={providerButtonClass}>
          {t('legacy.login.google')}
        </button>
        <button type="button" disabled className={providerButtonClass}>
          {t('legacy.login.apple')}
        </button>
        <p className="text-[10.5px] leading-snug text-muted">
          {t('legacy.login.providersSoon')}
        </p>
      </div>

      {!configured && (
        <p
          role="status"
          className="rounded-xl border border-border bg-bg-elevated px-3 py-2 text-xs leading-relaxed text-muted"
        >
          {t('legacy.login.errors.notConfigured')}
        </p>
      )}

      {linkError && (
        <p
          role="alert"
          className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs leading-relaxed text-danger"
        >
          {t('legacy.login.linkExpired')}
        </p>
      )}

      {step.kind === 'email' && (
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
          <label className="block space-y-1.5">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.19em] text-muted">
              {t('legacy.login.emailLabel')}
            </span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={!configured || busy}
              className="min-h-[48px] w-full rounded-xl border border-border bg-bg-elevated px-3 text-sm text-fg outline-none focus:border-cta disabled:opacity-50"
            />
          </label>
          <Button
            type="submit"
            variant="primary"
            size="md"
            className="w-full"
            disabled={!configured || busy}
          >
            {busy ? t('legacy.login.sending') : t('legacy.login.sendLink')}
          </Button>
        </form>
      )}

      {step.kind === 'confirm-new' && (
        <div className="space-y-3">
          <p
            role="status"
            className="rounded-xl border border-cta/40 bg-cta/10 px-3 py-2 text-xs leading-relaxed text-accent-soft"
          >
            {t('legacy.login.newAccountWarning')}
          </p>
          <Button
            type="button"
            variant="primary"
            size="md"
            className="w-full"
            disabled={busy}
            onClick={handleConfirmNew}
          >
            {t('legacy.login.newAccountConfirm')}
          </Button>
          <button type="button" onClick={backToEmail} disabled={busy} className={secondaryTextButtonClass}>
            {t('legacy.login.changeEmail')}
          </button>
        </div>
      )}

      {step.kind === 'sent' && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-normal tracking-wide text-fg">
            {t('legacy.login.checkEmailTitle')}
          </h2>
          <p className="text-xs leading-relaxed text-muted">
            {t('legacy.login.checkEmailBody', { email: step.email })}
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void verify(code)
            }}
            className="space-y-2"
          >
            <label className="block space-y-1.5">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.19em] text-muted">
                {t('legacy.login.codeLabel')}
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={EMAIL_CODE_LENGTH}
                value={code}
                onChange={(event) => handleCodeChange(event.target.value)}
                onPaste={handleCodePaste}
                disabled={!configured || busy || verifying}
                className="min-h-[48px] w-full rounded-xl border border-border bg-bg-elevated px-3 text-sm tracking-[0.3em] text-fg outline-none focus:border-cta disabled:opacity-50"
              />
            </label>
            <Button
              type="submit"
              variant="primary"
              size="md"
              className="w-full"
              disabled={!configured || busy || verifying || !isValidEmailCode(code)}
            >
              {verifying ? t('legacy.login.verifying') : t('legacy.login.verifyCode')}
            </Button>
          </form>
          <p className="text-xs leading-relaxed text-muted">
            {t('legacy.login.linkAlsoWorks')}
          </p>
          <Button
            type="button"
            variant="outline"
            size="md"
            className="w-full"
            disabled={busy || verifying || remaining > 0}
            onClick={handleResend}
          >
            {remaining > 0
              ? t('legacy.login.resendIn', { n: remaining })
              : t('legacy.login.resend')}
          </Button>
          <button
            type="button"
            onClick={backToEmail}
            disabled={busy || verifying}
            className={secondaryTextButtonClass}
          >
            {t('legacy.login.changeEmail')}
          </button>
        </div>
      )}

      {errorKey && (
        <p
          role="alert"
          className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs leading-relaxed text-danger"
        >
          {t(errorKey)}
        </p>
      )}
    </div>
  )
}
