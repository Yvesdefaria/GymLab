/// <reference types="node" />
// Propósito: Guardrail de H8 — EntrenarPage queda como orquestador delgado y el home se reparte en hooks de resumen/insights y secciones presentables.
// Cubre: Fase 160 · T3 (S2, 07c H8) · Ejecutar: npm test
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../src', import.meta.url))

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const readSource = (relative: string) =>
  stripComments(readFileSync(path.join(SRC, relative), 'utf8'))

const lineCount = (relative: string): number =>
  readFileSync(path.join(SRC, relative), 'utf8').trimEnd().split(/\r?\n/).length

const countOf = (source: string, pattern: RegExp): number => source.match(pattern)?.length ?? 0

describe('home: EntrenarPage dividida (07c H8)', () => {
  it('EntrenarPage es un orquestador delgado (≤ 100 líneas y ≤ 15 imports)', () => {
    expect(lineCount('pages/EntrenarPage.tsx')).toBeLessThanOrEqual(100)
    const page = readSource('pages/EntrenarPage.tsx')
    expect(countOf(page, /^import\s/gm)).toBeLessThanOrEqual(15)
  })

  it('la página no consulta datos de logros ni deriva el resumen del home', () => {
    const page = readSource('pages/EntrenarPage.tsx')
    expect(page).not.toContain('useAchievementsData')
    expect(page).not.toMatch(/useTrainingStats|useCompletedSets|useExerciseCatalog|useStepDays/)
    expect(page).not.toMatch(
      /calcStreak\(|buildWeeklySummary\(|groupSetsByExercise\(|buildVolumeByWorkout\(|formatDate\(/,
    )
  })

  it('los bloques extraídos existen y conservan las fuentes de una sola consulta', () => {
    for (const file of [
      'pages/entrenar/useHomeSummary.ts',
      'pages/entrenar/useHomeInsights.ts',
      'components/home/HomeHeroSection.tsx',
      'components/home/HomeProgressSection.tsx',
      'components/home/HomeInsightsSection.tsx',
      'components/home/HomeFooterLinks.tsx',
    ]) {
      expect(existsSync(path.join(SRC, file)), file).toBe(true)
    }

    const summary = readSource('pages/entrenar/useHomeSummary.ts')
    expect(summary).toContain('useTrainingStats')
    expect(summary).toContain('useExerciseCatalog')
    expect(countOf(summary, /useRoutineDaysWithItems\(/g)).toBe(1)
    expect(summary).not.toMatch(/useRoutineDays\(|useRoutineDay\(/)

    const insights = readSource('pages/entrenar/useHomeInsights.ts')
    expect(insights).toContain('useStepDays')
    expect(insights).not.toContain('useAchievementsData')
  })
})
