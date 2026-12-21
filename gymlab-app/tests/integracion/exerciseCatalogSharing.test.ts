/// <reference types="node" />
// Propósito: Guardrail de H4 — una sola lectura completa del catálogo en el provider, sin getAll en useSessionVerdicts, allowlist explícita de hooks con getAll y consumidores del proveedor usando los selectores de entrenamiento.
// Cubre: Fase 160 · T2 (S2, 07c H4) · Ejecutar: npm test
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../src', import.meta.url))

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) return walk(full)
    return /\.(ts|tsx)$/.test(entry) ? [full] : []
  })

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const sourceFiles = walk(SRC)
const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/')
const readSource = (relativePath: string) =>
  stripComments(readFileSync(path.join(SRC, relativePath), 'utf8'))

// Hooks autorizados a llamar `getAll()` (07c H4 paso 5). Cada entrada es deuda
// transitoria de su propia familia; cualquier hook nuevo con getAll() debe pasar
// por revisión y no puede agregarse implícitamente.
const HOOKS_ALLOWED_TO_CALL_GET_ALL = new Set([
  'hooks/ExerciseCatalogProvider.tsx',
  'hooks/useAchievementsData.tsx',
  'hooks/useBenchmarkResults.ts',
  'hooks/useBodyMeasurements.ts',
  'hooks/useBodyProfile.ts',
  'hooks/useBodyWeight.ts',
  'hooks/useFoods.ts',
  'hooks/useGuides.ts',
  'hooks/useLastWorkout.ts',
  'hooks/useMeals.ts',
  'hooks/usePRs.ts',
  'hooks/usePapers.ts',
  'hooks/usePeriodization.ts',
  'hooks/useProgressPhotos.ts',
  'hooks/useRoutines.ts',
  'hooks/useSessionJournal.ts',
  'hooks/useSkinfolds.ts',
  'hooks/useStreak.ts',
  'hooks/useSupplements.ts',
  'hooks/useWorkoutSets.ts',
  'hooks/useWorkouts.ts',
])

describe('H4 — catálogo compartido y lecturas completas acotadas', () => {
  it('exerciseRepo.getAll() vive una sola vez, en ExerciseCatalogProvider', () => {
    const owners = sourceFiles
      .filter((file) => /exerciseRepo\.getAll\s*\(/.test(stripComments(readFileSync(file, 'utf8'))))
      .map(relative)

    expect(owners.filter((file) => !file.startsWith('data/'))).toEqual([
      'hooks/ExerciseCatalogProvider.tsx',
    ])
    // El orquestador del import CSV conserva su lectura puntual y no reactiva
    // (fuera de UI/hooks; no es una query de pantalla).
    expect(owners.filter((file) => file.startsWith('data/'))).toEqual(['data/importCsv.ts'])

    const hook = readSource('hooks/useExerciseCatalog.ts')
    expect(hook).not.toMatch(/exerciseRepo\.getAll|useLiveQuery/)
    expect(hook).toContain('ExerciseCatalogContext')

    const providers = readSource('app/providers.tsx')
    expect(providers.match(/<ExerciseCatalogProvider/g) ?? []).toHaveLength(1)
  })

  it('useExerciseCatalog mantiene la firma y todos los consumidores comparten el provider', () => {
    const hook = readSource('hooks/useExerciseCatalog.ts')
    expect(hook).toMatch(/useExerciseCatalog = \(\): ExerciseCatalogValue/)
    expect(hook).toMatch(/useContext\(ExerciseCatalogContext\)/)

    for (const consumer of [
      'components/calculators/OneRmExerciseSelector.tsx',
      'components/periodization/PeriodizationSection.tsx',
      'components/session/TechniqueChecklist.tsx',
      'components/settings/MuscleCoverageSection.tsx',
      'components/stats/EntrenoTab.tsx',
      'components/workout/useExercisePickerData.ts',
      'hooks/activeSession/useSessionStore.ts',
      'hooks/useMuscleExplorer.ts',
      'hooks/useRoutineCoverage.ts',
      'hooks/useRoutinePlan.ts',
      'pages/CuerpoPage.tsx',
      'pages/EjercicioDetailPage.tsx',
      'pages/EjerciciosPage.tsx',
      'pages/entrenar/useHomeSummary.ts',
      'pages/ObjetivosPage.tsx',
      'pages/PerfilHistorialPage.tsx',
      'pages/PerfilPage.tsx',
    ]) {
      expect(readSource(consumer)).toContain('useExerciseCatalog')
    }
  })

  it('useSessionVerdicts no hace getAll de workoutRepo ni workoutSetRepo', () => {
    const hook = readSource('hooks/useSessionVerdicts.ts')
    expect(hook).not.toMatch(/\.getAll\s*\(/)
    expect(hook).not.toMatch(/workoutRepo|workoutSetRepo/)
  })

  it('solo los hooks de la allowlist explícita llaman getAll()', () => {
    const offenders = sourceFiles
      .map(relative)
      .filter((file) => file.startsWith('hooks/') && /\.getAll\s*\(/.test(readSource(file)))
      .filter((file) => !HOOKS_ALLOWED_TO_CALL_GET_ALL.has(file))

    expect(offenders).toEqual([])
  })

  it('consumidores dentro del proveedor leen training/completedSets en vez de re-consultar', () => {
    const expectations: Array<{ file: string; forbidden: RegExp; required: string }> = [
      { file: 'hooks/activeSession/useSessionStore.ts', forbidden: /usePRs\b|useStreak\b/, required: 'useTrainingStats' },
      { file: 'hooks/useMuscleExplorer.ts', forbidden: /usePRs\b/, required: 'useTrainingStats' },
      { file: 'hooks/useWorkoutSummary.ts', forbidden: /usePRs\b|useWorkouts\b/, required: 'useTrainingStats' },
      { file: 'hooks/useLastWorkout.ts', forbidden: /workoutRepo\.getAll/, required: 'useTrainingStats' },
      { file: 'hooks/useWorkoutVolumes.ts', forbidden: /useWorkoutSets\b/, required: 'useCompletedSets' },
      { file: 'components/workout/WorkoutDetail.tsx', forbidden: /usePRs\b/, required: 'useTrainingStats' },
      { file: 'components/workout/SessionVerdicts.tsx', forbidden: /workoutRepo|workoutSetRepo/, required: 'useTrainingStats' },
      { file: 'components/periodization/PeriodizationSection.tsx', forbidden: /useWorkouts\b/, required: 'useTrainingStats' },
      { file: 'components/stats/CuerpoTab.tsx', forbidden: /useWorkouts\b/, required: 'useTrainingStats' },
      { file: 'pages/CalendarioPage.tsx', forbidden: /useWorkouts\b/, required: 'useTrainingStats' },
      { file: 'pages/entrenar/useHomeSummary.ts', forbidden: /usePRs\b|useWorkouts\b|useWorkoutSets\b/, required: 'useTrainingStats' },
      { file: 'pages/OneRepMaxPage.tsx', forbidden: /usePRs\b/, required: 'useTrainingStats' },
    ]

    for (const { file, forbidden, required } of expectations) {
      const source = readSource(file)
      expect(source, file).not.toMatch(forbidden)
      expect(source, file).toContain(required)
    }
  })
})
