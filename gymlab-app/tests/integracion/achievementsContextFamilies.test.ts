/// <reference types="node" />
// Propósito: Fijar la separación por familias del contexto de logros: StepsContext depende solo de stepDays y los consumidores de completedSets no se suscriben a pasos.
// Cubre: Fase 160 · T1 (S2-S3, 07c H1) · Ejecutar: npm test
// Invariante de FUENTE: si un contexto de familia vuelve a depender de otra familia
// (o un consumidor de training vuelve al contexto ancho o a pasos), este test lo caza.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../src', import.meta.url))

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const readSource = (relative: string) =>
  stripComments(readFileSync(path.join(SRC, relative), 'utf8'))

const blockBetween = (source: string, startMarker: string, endMarker: string): string => {
  const start = source.indexOf(startMarker)
  const end = source.indexOf(endMarker)
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  return source.slice(start, end)
}

describe('familias del contexto de logros (07c H1)', () => {
  it('StepsContext solo depende de stepDays', () => {
    const provider = readSource('hooks/useAchievementsData.tsx')
    const stepsBlock = blockBetween(
      provider,
      'const stepsValue = useMemo',
      'const bodyValue = useMemo',
    )
    expect(stepsBlock).toContain('stepDays')
    expect(stepsBlock).not.toMatch(/workouts|completedSets|meals|bodyWeights|prs|claims/)

    const stepsContext = readSource('hooks/achievements/StepsContext.tsx')
    expect(stepsContext).toContain('stepDays')
    expect(stepsContext).not.toMatch(/workouts|completedSets|meals|bodyWeights|prs|claims/)
  })

  it('completedSets consumers no se suscriben a pasos', () => {
    const provider = readSource('hooks/useAchievementsData.tsx')
    const trainingBlock = blockBetween(
      provider,
      'const trainingValue = useMemo',
      'const stepsValue = useMemo',
    )
    expect(trainingBlock).toContain('completedSets')
    expect(trainingBlock).not.toContain('stepDays')

    const trainingContext = readSource('hooks/achievements/TrainingStatsContext.tsx')
    expect(trainingContext).toContain('completedSets')
    expect(trainingContext).not.toContain('stepDays')

    for (const consumer of [
      'components/stats/EntrenoTab.tsx',
      'components/periodization/PeriodizationSection.tsx',
      'pages/ObjetivosPage.tsx',
    ]) {
      const source = readSource(consumer)
      expect(source).toContain('useCompletedSets')
      expect(source).not.toMatch(/useStepDays|StepsContext|useAchievementsData/)
    }
  })

  it('los consumidores de un solo campo usan selectores de familia', () => {
    expect(readSource('pages/entrenar/useHomeInsights.ts')).toContain('useStepDays')
    expect(readSource('pages/entrenar/useHomeInsights.ts')).not.toContain('useAchievementsData')
    expect(readSource('pages/EntrenarPage.tsx')).not.toContain('useAchievementsData')
    expect(readSource('pages/StepsPage.tsx')).toContain('useStepDays')
    expect(readSource('pages/StepsPage.tsx')).toContain('useSavedIds')
    expect(readSource('pages/StepsPage.tsx')).not.toContain('useAchievementsData')
    expect(readSource('pages/PesoCorporalPage.tsx')).toContain('useBodyWeights')
    expect(readSource('pages/PesoCorporalPage.tsx')).not.toContain('useAchievementsData')
    expect(readSource('pages/ProgressPhotosCompareRoute.tsx')).toContain('useBodyWeights')
    expect(readSource('pages/ProgressPhotosCompareRoute.tsx')).not.toContain('useAchievementsData')
    // F160 T8: solo leen entrenos; con la fachada ancha se redibujaban con cada paso contado.
    for (const file of ['pages/CuerpoPage.tsx', 'pages/PerfilHistorialPage.tsx', 'hooks/useNotifications.ts']) {
      expect(readSource(file), file).not.toContain('useAchievementsData')
    }
  })
})
