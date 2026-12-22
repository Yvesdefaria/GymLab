// Propósito: los errores reales del SDK de Supabase se traducen al código propio correcto;
// solo «el correo no tiene cuenta» dispara el aviso de cuenta nueva (S3).
// Cubre: F148.4 T2 (S3) · Ejecutar: npx vitest run tests/unit/data/cuenta/authErrorMapping.test.ts
import { describe, expect, it } from 'vitest'
import { AuthApiError, AuthRetryableFetchError, AuthUnknownError } from '@supabase/auth-js'
import { mapAuthError } from '@/data/repositories/authRepo'

const api = (message: string, status: number, code?: string) => new AuthApiError(message, status, code)

describe('mapAuthError', () => {
  it.each([
    ['otp_disabled 422', api('Signups not allowed for otp', 422, 'otp_disabled'), 'user-not-found'],
    ['sin código, mensaje otp', api('Signups not allowed for otp', 422), 'user-not-found'],
    ['user_not_found 404', api('User not found', 404, 'user_not_found'), 'user-not-found'],
    ['signup_disabled (registro cerrado)', api('Signups not allowed for this instance', 422, 'signup_disabled'), 'server'],
    ['sin código, registro cerrado', api('Signups not allowed for this instance', 422), 'server'],
    ['email_provider_disabled', api('Email logins are disabled', 422, 'email_provider_disabled'), 'server'],
    ['email_address_invalid', api('Email address is invalid', 400, 'email_address_invalid'), 'invalid-email'],
    ['over_email_send_rate_limit', api('Rate limit', 429, 'over_email_send_rate_limit'), 'rate-limit'],
    ['429 sin código', api('Too many requests', 429), 'rate-limit'],
    ['validation_failed', api('Validation failed', 400, 'validation_failed'), 'server'],
    ['red caída', new AuthRetryableFetchError('Failed to fetch', 0), 'network'],
    ['502', new AuthRetryableFetchError('Bad gateway', 502), 'server'],
    ['desconocido', new AuthUnknownError('boom', new Error('x')), 'unknown'],
  ])('%s → %s', (_label, error, expected) => {
    expect(mapAuthError(error).code).toBe(expected)
  })
})
