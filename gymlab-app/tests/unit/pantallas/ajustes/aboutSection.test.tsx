// @vitest-environment jsdom
// Propósito: Acerca de: créditos visibles y texto MIT completo en el desplegable.
// Cubre: F156.4
// F156.4 — Acerca de: créditos visibles y texto MIT completo en el desplegable.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@/i18n'
import { AboutSection } from '@/components/settings/AboutSection'

afterEach(cleanup)

describe('AboutSection (F156.4)', () => {
  it('muestra los créditos y el texto MIT completo', () => {
    render(<AboutSection />)
    expect(screen.getByText('Acerca de')).toBeTruthy()
    expect(screen.getByText(/MuscleMap de Melih Colpan/)).toBeTruthy()
    expect(screen.getByText(/Copyright \(c\) 2026 Melih Colpan/)).toBeTruthy()
    expect(screen.getByText(/Permission is hereby granted/)).toBeTruthy()
    expect(screen.getByText(/Free Exercise DB/)).toBeTruthy()
  })

  it('enlaza a las fuentes y al texto de la Unlicense', () => {
    render(<AboutSection />)
    expect(screen.getByRole('link', { name: 'MIT' }).getAttribute('href')).toBe(
      'https://github.com/melihcolpan/MuscleMap',
    )
    expect(screen.getByRole('link', { name: 'Unlicense' }).getAttribute('href')).toBe(
      'https://unlicense.org/UNLICENSE',
    )
  })
})
