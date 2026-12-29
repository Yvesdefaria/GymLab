/// <reference types="node" />
// Propósito: toda ventana a pantalla completa se anuncia como diálogo con nombre y se cierra con Escape o el back físico.
// Cubre: F160.F · Ejecutar: npm test -- dialogSemantics
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../src', import.meta.url))
// El onboarding es obligatorio la primera vez: no se puede descartar.
const NOT_DISMISSIBLE = ['components/onboarding/OnboardingWizard.tsx']

const overlays = (readdirSync(SRC, { recursive: true }) as string[])
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.tsx'))
  .map((file) => ({ file, code: readFileSync(path.join(SRC, file), 'utf8') }))
  .filter(({ code }) => /\bfixed inset-0\b/.test(code))

describe('ventanas a pantalla completa', () => {
  it('la búsqueda encuentra ventanas (control)', () => {
    expect(overlays.length).toBeGreaterThan(8)
  })

  it('todas son diálogos modales con nombre', () => {
    const wrong = overlays.filter(
      ({ code }) =>
        !/role=(\{role\}|"(alert)?dialog")/.test(code) ||
        !code.includes('aria-modal="true"') ||
        !/aria-label(ledby)?/.test(code),
    )
    expect(wrong.map(({ file }) => file)).toEqual([])
  })

  it('todas se cierran con Escape y con el back físico', () => {
    const wrong = overlays.filter(
      ({ file, code }) => !NOT_DISMISSIBLE.includes(file) && !/useOverlayDismiss\(/.test(code),
    )
    expect(wrong.map(({ file }) => file)).toEqual([])
  })
})
