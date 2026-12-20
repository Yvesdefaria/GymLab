// @vitest-environment jsdom
// Propósito: Entrada al explorador desde /cuerpo (F155.2).
// Cubre: F155.2
// Entrada al explorador desde /cuerpo (F155.2).
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@/i18n'
import { CuerpoLinks } from '@/components/body/CuerpoLinks'

afterEach(cleanup)

describe('CuerpoLinks', () => {
  it('suma la fila «Explorar músculos» hacia /musculos', () => {
    render(
      <MemoryRouter>
        <CuerpoLinks />
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: /Explorar músculos/ })
    expect(link.getAttribute('href')).toBe('/musculos')
  })
})
