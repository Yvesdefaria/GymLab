// Propósito: El footer de la imagen de sesión usa texto limpio en español e inglés.
// Cubre: F94
import { describe, expect, it } from 'vitest'
import { en } from '@/i18n/locales/en'
import { es } from '@/i18n/locales/es'

describe('F94 — footer de la imagen de sesión', () => {
  it('usa texto limpio en ambos idiomas', () => {
    expect(es.share.footer).toBe('Entrena con GymLab')
    expect(en.share.footer).toBe('Train with GymLab')
    expect(es.share.footer).not.toContain('💪')
    expect(en.share.footer).not.toContain('💪')
  })
})
