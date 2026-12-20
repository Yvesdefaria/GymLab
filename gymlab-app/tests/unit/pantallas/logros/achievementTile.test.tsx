// @vitest-environment jsdom
// Propósito: Tarjeta de la vitrina de logros.
// Cubre: F132.4
// F132.4: tarjeta de la vitrina de logros. Pinnea que el progreso declarativo
// siga vivo en la tarjeta (mismos data-progress/aria que el e2e) y que un
// target 0 no pinte una barra vacía ni un «0 de 0».
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { applyLanguage, i18n } from '@/i18n'
import { AchievementTile } from '@/components/achievements/AchievementTile'
import { AchievementDetailSheet } from '@/components/achievements/AchievementDetailSheet'
import type { Achievement } from '@/domain/achievements'

const ACH: Achievement = {
  id: 'primer-paso',
  titleKey: 'achievements.items.primerPaso.title',
  descriptionKey: 'achievements.items.primerPaso.desc',
  icon: 'Footprints',
}

const REPEATABLE: Achievement = {
  id: 'volumen-semanal',
  titleKey: 'achievements.items.volumenSemanal.title',
  descriptionKey: 'achievements.items.volumenSemanal.desc',
  icon: 'Dumbbell',
  conditionKey: 'achievements.items.volumenSemanal.condition',
}

const CONSISTENCY: Achievement = {
  id: 'consistencia-4s',
  titleKey: 'achievements.items.constancia4s.title',
  descriptionKey: 'achievements.items.constancia4s.desc',
  icon: 'CalendarCheck',
}

beforeEach(async () => {
  await i18n.changeLanguage('es')
})

afterEach(() => cleanup())

describe('AchievementTile', () => {
  it('omite la barra cuando el target es 0', () => {
    render(
      <AchievementTile
        achievement={ACH}
        unlocked={false}
        count={0}
        progress={{ id: ACH.id, current: 0, target: 0, completed: false }}
        lang="es"
        onOpen={() => {}}
      />
    )
    expect(document.querySelector('[data-progress="primer-paso"]')).toBeNull()
    expect(screen.queryByText(/de 0/)).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('pinta la barra accesible y ya no muestra ×N en la medalla', () => {
    render(
      <AchievementTile
        achievement={ACH}
        unlocked
        count={3}
        progress={{ id: ACH.id, current: 1, target: 1, completed: true }}
        lang="es"
        onOpen={() => {}}
      />
    )
    expect(screen.queryByText('×3')).toBeNull()
    // El botón estirado no debe volver presentacional la barra: ambos roles
    // tienen que estar expuestos en el árbol de accesibilidad (R3-A11Y-PROGRESS).
    expect(screen.getByRole('button', { name: 'Primer paso' })).not.toBeNull()
    expect(screen.getByRole('progressbar')).not.toBeNull()
    const bar = document.querySelector('[data-progress="primer-paso"]')
    expect(bar?.getAttribute('role')).toBe('progressbar')
    expect(bar?.getAttribute('aria-valuenow')).toBe('1')
    expect(bar?.getAttribute('aria-valuemax')).toBe('1')
  })

  it('mantiene el metal y el estado bloqueado en la medalla', () => {
    render(<AchievementTile achievement={ACH} unlocked={false} count={0} lang="es" onOpen={() => {}} />)
    const medal = document.querySelector('[data-achievement="primer-paso"]')
    const label = medal?.getAttribute('aria-label') ?? ''
    expect(label).toContain('hierro')
    expect(label).toContain('chapa bloqueada')
  })

  it('traduce el nombre del metal en el aria-label según el idioma', async () => {
    // EN es un bundle dinámico: applyLanguage lo carga antes de cambiar.
    await applyLanguage('en')
    render(<AchievementTile achievement={ACH} unlocked={false} count={0} lang="en" onOpen={() => {}} />)
    const label = document.querySelector('[data-achievement="primer-paso"]')?.getAttribute('aria-label') ?? ''
    expect(label).toContain('iron')
    expect(label).not.toContain('hierro')
    await i18n.changeLanguage('es')
  })

  it('el detalle nombra el tier hierro con su traducción, no con la clave cruda', () => {
    render(<AchievementDetailSheet achievement={ACH} unlocked count={1} lang="es" onClose={() => {}} />)
    expect(document.body.textContent).not.toContain('achievements.tier.iron')
    expect(document.body.textContent).toContain('Hierro')
  })

  // F158/T6: un repetible pinta el ciclo actual (no el máximo histórico) y su
  // etiqueta; el contrato data-progress/aria se conserva para el e2e.
  it('pinta el progreso del ciclo actual en un logro repetible', () => {
    render(
      <AchievementTile
        achievement={REPEATABLE}
        unlocked
        count={2}
        progress={{ id: REPEATABLE.id, current: 10_000, target: 10_000, completed: true }}
        cycle={{ unit: 'week', current: 4_000, target: 10_000, labelKey: 'achievements.cycle.week' }}
        lang="es"
        onOpen={() => {}}
      />
    )

    const bar = document.querySelector('[data-progress="volumen-semanal"]')
    expect(bar?.getAttribute('aria-valuenow')).toBe('4000')
    expect(bar?.getAttribute('aria-valuemax')).toBe('10000')
    expect(screen.getByText(/Esta semana/)).not.toBeNull()
  })

  it('no muestra etiqueta de ciclo en un logro de una sola vez', () => {
    render(
      <AchievementTile
        achievement={ACH}
        unlocked
        count={1}
        progress={{ id: ACH.id, current: 1, target: 1, completed: true }}
        lang="es"
        onOpen={() => {}}
      />
    )

    expect(screen.queryByText(/Esta semana|Hoy|Este mes/)).toBeNull()
    expect(screen.getByRole('progressbar')).not.toBeNull()
  })

  it('el detalle muestra el intervalo de repetición y el ×N', () => {
    render(
      <AchievementDetailSheet
        achievement={REPEATABLE}
        unlocked
        count={2}
        cycle={{ unit: 'week', current: 4_000, target: 10_000, labelKey: 'achievements.cycle.week' }}
        lang="es"
        onClose={() => {}}
      />
    )

    expect(screen.getByText('Se puede ganar una vez por semana')).not.toBeNull()
    expect(screen.getByText('conseguido 2 veces')).not.toBeNull()
  })

  it('el detalle de una racha muestra el bloque, no el período', () => {
    render(
      <AchievementDetailSheet
        achievement={CONSISTENCY}
        unlocked={false}
        count={0}
        cycle={{ unit: 'run', current: 1, target: 4, labelKey: 'achievements.cycle.week' }}
        lang="es"
        onClose={() => {}}
      />
    )

    expect(screen.getByText('Se puede volver a ganar cada 4 semanas')).not.toBeNull()
  })
})
