// Propósito: H11 · el arranque no carga locales estáticos ni el overlay EN completo del catálogo, y useThemeColors queda separado de Recharts.
// Cubre: Fase 160 Ola 3 (T4, S2/S3, 07c H11) · Ejecutar: npx vitest run tests/integracion/bundleBudgetH11.test.ts
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const SRC = path.join(APP, 'src')

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const readSource = (relative: string) =>
  stripComments(readFileSync(path.join(SRC, relative), 'utf8'))

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(name) ? [full] : []
  })

describe('Fase 160 Ola 3 — H11 presupuesto de arranque', () => {
  it('src/i18n/index.ts no importa estáticamente ningún locale y espera la carga antes de cambiar idioma', () => {
    const source = readSource('i18n/index.ts')
    expect(source).not.toMatch(/(^|\n)\s*import\s+(?!type\b)[^\n;]*from\s+['"]\.\/locales\/(?:es|en)['"]/)
    expect(source).toMatch(/import\(\s*['"]\.\/locales\/es['"]\s*\)/)
    expect(source).toMatch(/import\(\s*['"]\.\/locales\/en['"]\s*\)/)
    expect(source.indexOf('await loadLocale')).toBeGreaterThan(-1)
    expect(source.indexOf('await loadLocale')).toBeLessThan(source.indexOf('changeLanguage(lang)'))
  })

  it('useThemeColors no importa recharts ni módulos de charts y Recharts queda en su propio chunk', () => {
    const hook = readSource('hooks/useThemeColors.ts')
    expect(hook).not.toMatch(/from\s+['"]recharts['"]/)
    expect(hook).not.toMatch(/from\s+['"]@\/components\/charts/)
    const vite = stripComments(readFileSync(path.join(APP, 'vite.config.ts'), 'utf8'))
    expect(vite).toMatch(/name:\s*['"]vendor-recharts['"]/)
  })

  it('el arranque no importa el barrel agregado del catálogo EN: se consume por dominio', () => {
    for (const relative of [
      'i18n/catalog/labels.ts',
      'i18n/catalog/exercises.ts',
      'i18n/catalog/routines.ts',
    ]) {
      expect(existsSync(path.join(SRC, relative)), `falta ${relative}`).toBe(true)
    }

    const bootFiles = [
      ...walk(path.join(SRC, 'hooks')),
      ...walk(path.join(SRC, 'components/home')),
      ...walk(path.join(SRC, 'pages/entrenar')),
      path.join(SRC, 'pages/EntrenarPage.tsx'),
    ].filter((file) => existsSync(file))

    const offenders = bootFiles
      .filter((file) => {
        const source = stripComments(readFileSync(file, 'utf8'))
        return /from\s+['"]@\/i18n\/catalog(?:\/en)?['"]/.test(source)
      })
      .map((file) => path.relative(SRC, file))

    expect(offenders).toEqual([])
  })
})
