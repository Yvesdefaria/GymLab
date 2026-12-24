// @vitest-environment jsdom
// Propósito: La página /mas valida el avatar restaurado con isSafeAvatarUri como /perfil.
// Cubre: validar el avatar de /mas con isSafeAvatarUri
// /mas debe aplicar la misma puerta que /perfil: un avatar restaurado por backup
// no puede terminar como src remoto (beacon con IP/Referer).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@/i18n'

const avatar = vi.hoisted(() => ({ current: '' }))

vi.mock('@/hooks/useAvatar', () => ({
  useAvatar: () => ({ avatarUri: avatar.current, setAvatar: vi.fn() }),
}))
vi.mock('@/hooks/useProfileName', () => ({
  useProfileName: () => ({ name: 'Yves', setName: vi.fn() }),
}))
vi.mock('@/hooks/useActiveProgram', () => ({
  useActiveProgram: () => ({ routine: null }),
}))
vi.mock('@/hooks/usePeriodization', () => ({
  usePeriodization: () => ({ activePlan: null }),
}))

import { MasPage } from '@/pages/MasPage'

const renderMas = () =>
  render(
    <MemoryRouter initialEntries={['/mas']}>
      <MasPage />
    </MemoryRouter>,
  )

describe('MasPage avatar', () => {
  beforeEach(() => {
    avatar.current = ''
  })

  afterEach(cleanup)

  it('no renderiza un avatar remoto restaurado', () => {
    avatar.current = 'https://collector.example/gymlab.png?src=mas'
    const { container } = renderMas()
    expect(container.querySelector('img[src^="https://collector.example"]')).toBeNull()
  })

  it('sí renderiza un preset local permitido', () => {
    avatar.current = '/avatars/avatar-01.jpg'
    const { container } = renderMas()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/avatars/avatar-01.jpg')
  })

  it('cae a la inicial cuando el avatar no es seguro', () => {
    avatar.current = 'javascript:alert(1)'
    const { container } = renderMas()
    expect(container.querySelector('img')).toBeNull()
  })

  it('expone Reloj con descripción honesta y sin promesa de marcas', () => {
    const { container } = renderMas()
    const link = screen.getByText('Reloj').closest('a')
    expect(link?.getAttribute('href')).toBe('/wearables')
    expect(screen.getByText('Pulso, sueño y entrenos desde Health Connect')).toBeTruthy()
    expect(container.textContent).not.toMatch(/Apple Watch, Garmin, Fitbit/)
  })
})
