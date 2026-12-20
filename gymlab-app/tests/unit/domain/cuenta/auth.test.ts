// Propósito: Validación del correo antes de pedir el enlace de inicio de sesión.
// Cubre: F148.4
// F148.4: validación del correo antes de pedir el enlace de inicio de sesión.
import { describe, expect, it } from 'vitest'
import { isValidEmail, normalizeEmail } from '@/domain/auth'

describe('correo para el enlace de inicio de sesión', () => {
  it.each(['yo@ejemplo.com', 'a.b+gym@sub.dominio.es', ' Yo@Ejemplo.com '])('%s es válido', (e) => {
    expect(isValidEmail(e)).toBe(true)
  })
  it.each(['', 'yo', 'yo@', '@ejemplo.com', 'yo@ejemplo', 'yo ejemplo@x.com', 'yo@@x.com'])('%s no es válido', (e) => {
    expect(isValidEmail(e)).toBe(false)
  })
  it('normaliza espacios y mayúsculas', () => {
    expect(normalizeEmail(' Yo@Ejemplo.COM ')).toBe('yo@ejemplo.com')
  })
})
