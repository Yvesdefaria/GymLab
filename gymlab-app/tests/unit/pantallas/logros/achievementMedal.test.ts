// Propósito: Tests de la chapa-medalla (estilo medalla de racha de BO2): forma por dificultad, metal por tier, emblema sólido y cinta.
// Cubre: F93
// Tests de la chapa-medalla (estilo medalla de racha de BO2): forma por
// dificultad, metal por tier, emblema sólido y cinta. Render real vía
// renderToStaticMarkup (sin DOM).
import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '@/i18n'
import { AchievementMedal } from '@/components/achievements/AchievementMedal'
import { getAchievement, ACHIEVEMENT_TIERS } from '@/domain/achievements'

const render = (props: Parameters<typeof AchievementMedal>[0]) =>
  renderToStaticMarkup(createElement(AchievementMedal, props))

const primerPaso = getAchievement('primer-paso')!
const sesiones500 = getAchievement('sesiones-500')!

describe('AchievementMedal', () => {
  it('deriva tier y forma del logro: el hierro es rectángulo y el platino círculo', () => {
    const iron = render({ achievement: primerPaso, unlocked: true, count: 1 })
    expect(iron).toContain('data-tier="iron"')
    expect(iron).toContain('data-shape="rect"')

    const plat = render({ achievement: sesiones500, unlocked: true, count: 1 })
    expect(plat).toContain('data-tier="platinum"')
    expect(plat).toContain('data-shape="circle"')
  })

  it('el número de lados crece con la dificultad del tier', () => {
    const shapeByTier: Record<string, string> = {
      iron: 'rect',
      bronze: 'penta',
      silver: 'hexa',
      gold: 'octa',
      platinum: 'circle',
    }
    for (const [tier, shape] of Object.entries(shapeByTier)) {
      const esperado = Object.keys(ACHIEVEMENT_TIERS).find((id) => ACHIEVEMENT_TIERS[id] === tier)
      if (!esperado) continue
      const html = render({ achievement: getAchievement(esperado)!, unlocked: true, count: 1 })
      expect(html).toContain(`data-shape="${shape}"`)
    }
  })

  it('no pinta el contador ×N: el nivel va en el color', () => {
    const html = render({ achievement: primerPaso, unlocked: true, count: 3 })
    expect(html).not.toContain('×')
  })

  it('etiqueta la chapa bloqueada como tal para accesibilidad', () => {
    const html = render({ achievement: sesiones500, unlocked: false, count: 0 })
    expect(html.toLowerCase()).toContain('bloqueada')
  })

  it('etiqueta la chapa desbloqueada con el metal de su tier', () => {
    const html = render({ achievement: primerPaso, unlocked: true, count: 1 })
    expect(html.toLowerCase()).toContain('hierro')
  })

  it('no muestra metal más alto que su tier', () => {
    const html = render({ achievement: primerPaso, unlocked: true, count: 1 })
    expect(html.toLowerCase()).not.toContain('platino')
  })

  it('renderiza una sola pieza SVG y ningún icono de otro logro', () => {
    const html = render({ achievement: primerPaso, unlocked: true, count: 1 })
    expect(html).toContain('data-achievement="primer-paso"')
    expect(html).not.toContain('sesiones-500')
    expect(html.match(/<svg/g) ?? []).toHaveLength(1)
  })

  it('muestra la variante concedida en el aria-label y el atributo data-variant', () => {
    const html = render({ achievement: primerPaso, unlocked: true, count: 1, variant: 'radiant' })
    expect(html).toContain('data-variant="radiant"')
    expect(html).toContain('Radiante')
  })

  it('sin variante no pinta atributo data-variant ni etiqueta de colección', () => {
    const html = render({ achievement: primerPaso, unlocked: true, count: 1 })
    expect(html).not.toContain('data-variant')
  })

  it('acepta una forma forzada para separar dificultad de nivel', () => {
    const html = render({ achievement: primerPaso, unlocked: true, count: 1, shape: 'octa' })
    expect(html).toContain('data-tier="iron"')
    expect(html).toContain('data-shape="octa"')
  })
})
