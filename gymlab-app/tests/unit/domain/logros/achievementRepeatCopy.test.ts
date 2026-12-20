// Propósito: El copy de cada logro repetible explica su repetición en español e inglés.
// Cubre: logros-repetibles S7
// Rediseño de repetición (S7 de odd/tasks/logros-repetibles.md): el copy de
// cada logro repetible dice la repetición de forma explícita, en los dos idiomas.
import { describe, expect, it } from 'vitest'
import { ACHIEVEMENTS } from '@/domain/achievements'
import { REPEAT_POLICIES } from '@/domain/achievementClaims'
import { es } from '@/i18n/locales/es'
import { en } from '@/i18n/locales/en'

const resolve = (bundle: unknown, key: string): string => {
  const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], bundle)
  return typeof value === 'string' ? value : ''
}

const repeatables = ACHIEVEMENTS.filter((achievement) => REPEAT_POLICIES[achievement.id])

describe('copy de los logros repetibles', () => {
  it('cubre las 24 políticas del mapa aprobado', () => {
    expect(repeatables).toHaveLength(24)
  })

  it.each(repeatables.map((achievement) => [achievement.id, achievement.descriptionKey]))(
    '%s dice que se repite en español e inglés',
    (_id, key) => {
      expect(resolve(es, key)).toMatch(/^Cada /)
      expect(resolve(en, key)).toMatch(/^Every /)
    },
  )
})
