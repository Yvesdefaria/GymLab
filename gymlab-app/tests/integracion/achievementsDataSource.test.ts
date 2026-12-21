/// <reference types="node" />
// Propósito: Invariantes de la capa única de datos de logros (F103/T6).
// Cubre: F103/T6
// Invariantes de la capa única de datos de logros (F103/T6). El fan-out de
// liveQueries —incluido el scan en streaming de workoutSets completados— debe
// vivir en UN solo módulo del que dependen el host global y /logros; si vuelve a
// aparecer un segundo scan, el costo por navegación regresa sin que la suite lo vea.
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

// Quita comentarios para auditar CÓDIGO: la prosa de los módulos cita el scan y
// los patrones prohibidos, y daría falsos positivos.
const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const sourceFiles = walk(SRC)
const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/')
const readSource = (name: string) => stripComments(readFileSync(path.join(SRC, name), 'utf8'))

// Scan en streaming de F91 (completed no está indexado): patrón exacto.
// F144.5: el scan vive en data/workoutSetRepo; el proveedor solo consume el repo.
const COMPLETED_SETS_SCAN = /toCollection\(\)\s*\.filter\(\s*\(s\)\s*=>\s*s\.completed\s*\)/
const PROVIDER = 'hooks/useAchievementsData.tsx'
const SCAN_OWNER = 'data/repositories/dexie/workoutSetRepo.ts'

describe('capa única de datos de logros', () => {
  it('el scan de series completadas vive en data y la derivación en un solo módulo', () => {
    const owners = sourceFiles.filter((file) => COMPLETED_SETS_SCAN.test(readSource(relative(file)))).map(relative)

    expect(owners).toEqual([SCAN_OWNER])

    const provider = readSource(PROVIDER)
    expect(provider).toContain('workoutSetRepo.getCompleted')
    expect(provider).not.toMatch(/@\/data\/repositories\/dexie\/db|toCollection/)
    expect(provider).toContain('deriveAchievementStats')
    expect(provider).toContain('progressForAll')
  })

  it('el host global consume la capa única y conserva el debounce de 600 ms', () => {
    const hook = readSource('hooks/useAchievements.ts')
    const writer = readSource('data/achievements/claimsWriter.ts')

    expect(hook).toContain("from './useAchievementsData'")
    expect(hook).not.toMatch(/useLiveQuery/)
    expect(hook).not.toMatch(/@\/data\/repositories\/dexie\/db/)
    expect(hook).toContain('evaluateAchievementClaims')
    expect(writer).toContain('EVALUATION_DEBOUNCE_MS = 600')
    // F158/T5: la evaluación pide candidatos y persiste claims; el camino viejo
    // de escritura de meta (unlocked/counts/snapshot) ya no existe.
    expect(writer).toContain('evaluateClaimCandidates')
    expect(writer).toContain('claimIfAbsent')
    expect(writer).not.toContain('evaluateAchievementPersistence')
    expect(writer).not.toMatch(/ACHIEVEMENT_SNAPSHOT_KEY|UNLOCKED_ACHIEVEMENTS_KEY/)
  })

  it('el proveedor deriva ids, contadores y chapas de los claims (F158/T5)', () => {
    const provider = readSource(PROVIDER)
    const writer = readSource('data/achievements/claimsWriter.ts')

    expect(provider).toContain('achievementClaimRepo.getAll')
    expect(provider).toContain('readModelFromClaims')
    expect(provider).toContain('bootstrapAchievementClaims')
    expect(writer).toContain('ensureAchievementClaimsBootstrapped')
    expect(provider).toContain('cycleProgressForAll')
    // Las claves legacy ya no son fuente del read model.
    expect(provider).not.toMatch(/UNLOCKED_ACHIEVEMENTS_KEY|ACHIEVEMENT_COUNTS_KEY|ACHIEVEMENT_SNAPSHOT_KEY/)
  })

  it('/logros consume la capa única sin declarar consultas propias', () => {
    const route = readSource('pages/AchievementsRoute.tsx')
    expect(route).not.toMatch(/useLiveQuery|metaRepo|toCollection/)
    expect(route).toContain('useAchievementProgress')

    const hook = readSource('hooks/useAchievementProgress.ts')
    expect(hook).not.toMatch(/useLiveQuery|@\/data\/repositories\/dexie\/db|toCollection/)
    expect(hook).toContain('useAchievementsData')
  })

  it('AppShell monta el proveedor de datos una sola vez', () => {
    const shell = readSource('components/layout/AppShell.tsx')

    expect(shell).toMatch(
      /import\s*\{[^}]*AchievementsDataProvider[^}]*\}\s*from\s*['"]@\/hooks\/useAchievementsData['"]/,
    )
    expect(shell.match(/<AchievementsDataProvider/g) ?? []).toHaveLength(1)
  })

  it('el gate ready espera también exercises y guides (sin reconciliar con mapas vacíos)', () => {
    const provider = readSource(PROVIDER)
    expect(provider).toContain('const [exercises, exercisesReady]')
    expect(provider).toContain('const [guides, guidesReady]')
    // La expresión del gate incluye ambos flags (R3-ready-gate de F103/T6): el
    // host no debe evaluar logros antes de que categorías/músculos/guías carguen.
    const ready = provider.match(/const ready =([\s\S]*?)\n\n/)?.[1] ?? ''
    expect(ready).toContain('exercisesReady')
    expect(ready).toContain('guidesReady')
  })

  it('perfil y pasos dejan de duplicar la lectura de meta de logros', () => {
    const perfil = readSource('pages/PerfilPage.tsx')
    expect(perfil).not.toMatch(/UNLOCKED_ACHIEVEMENTS_KEY|ACHIEVEMENT_COUNTS_KEY|COLLECTIBLES_KEY/)
    expect(perfil).toContain('useAchievementsData')

    const steps = readSource('pages/StepsPage.tsx')
    expect(steps).not.toMatch(/UNLOCKED_ACHIEVEMENTS_KEY/)
    expect(steps).toContain('useStepDays')
    expect(steps).toContain('useSavedIds')
    expect(steps).not.toContain('useAchievementsData')
  })
})
