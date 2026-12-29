// F150 U4/U5: normaliza errores de transporte de push/pull priorizando el estado HTTP
// (D3) sin filtrar mensajes crudos (nunca payloads ni tokens).
import { SyncPushTransportError } from '@/domain/sync'

export const normalizeSyncTransportError = (error: unknown): SyncPushTransportError => {
  if (error instanceof SyncPushTransportError) return error
  const record = typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {}
  const status =
    typeof record.status === 'number'
      ? record.status
      : typeof record.statusCode === 'number'
        ? record.statusCode
        : undefined
  const code =
    typeof record.code === 'string'
      ? record.code
      : typeof record.error_code === 'string'
        ? record.error_code
        : undefined
  const message = String(record.message ?? (typeof error === 'string' ? error : '')).toLowerCase()
  const name = typeof record.name === 'string' ? record.name : ''
  const isOfflineNavigator = (): boolean =>
    typeof navigator !== 'undefined' && navigator.onLine === false
  if (status === 401 || status === 403) return new SyncPushTransportError('unauthorized', 'unauthorized')
  if (status === 413) return new SyncPushTransportError('too_large', 'batch_too_large')
  if (status === 429) return new SyncPushTransportError('server', 'rate_limit')
  if (status === 0) {
    return isOfflineNavigator()
      ? new SyncPushTransportError('offline', 'offline')
      : new SyncPushTransportError('network', 'network')
  }
  if (code === '28000' || code === '42501') {
    return new SyncPushTransportError('unauthorized', 'unauthorized')
  }
  if (code === '54000' || message.includes('quota_exceeded')) {
    return new SyncPushTransportError('quota_exceeded', 'quota_exceeded')
  }
  if (message.includes('batch_too_large')) {
    return new SyncPushTransportError('too_large', 'batch_too_large')
  }
  if (message.includes('invalid_batch')) {
    return new SyncPushTransportError('invalid_batch', 'invalid_batch')
  }
  if (status !== undefined && status >= 500) {
    return new SyncPushTransportError('server', 'http_' + String(status))
  }
  if (status === undefined) {
    if (
      /unauthorized|not authenticated|jwt|token|refresh_token|permission denied/.test(message)
    ) {
      return new SyncPushTransportError('unauthorized', 'unauthorized')
    }
    if (message.includes('offline')) return new SyncPushTransportError('offline', 'offline')
    if (
      message.includes('network') ||
      message.includes('failed to fetch') ||
      name === 'TypeError' ||
      name === 'AuthRetryableFetchError' ||
      name === 'AbortError'
    ) {
      return new SyncPushTransportError('network', 'network')
    }
    return new SyncPushTransportError('server', 'transport_error')
  }
  if (
    /unauthorized|not authenticated|jwt|token|refresh_token|permission denied/.test(message)
  ) {
    return new SyncPushTransportError('unauthorized', 'unauthorized')
  }
  if (status >= 400) return new SyncPushTransportError('server', 'http_' + String(status))
  return new SyncPushTransportError('server', 'transport_error')
}
