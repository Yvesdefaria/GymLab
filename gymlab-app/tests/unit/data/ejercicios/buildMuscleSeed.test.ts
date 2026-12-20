// Propósito: El script build-muscle-seed reproduce la semilla muscular versionada de forma determinista.
// Cubre: fijar el contrato exact-only de la semilla muscular
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const fixtures: string[] = []

const aliases = [
  ['quadriceps', 'quadriceps'],
  ['shoulders', 'deltoids'],
  ['abdominals', 'abs'],
  ['chest', 'chest'],
  ['hamstrings', 'hamstring'],
  ['triceps', 'triceps'],
  ['biceps', 'biceps'],
  ['lats', 'upper-back'],
  ['middle back', 'upper-back'],
  ['calves', 'calves'],
  ['lower back', 'lower-back'],
  ['forearms', 'forearm'],
  ['glutes', 'gluteal'],
  ['traps', 'trapezius'],
  ['adductors', 'adductors'],
  ['abductors', 'gluteal'],
  ['neck', null],
] as const

const makeFixture = () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymlab-muscle-seed-'))
  fixtures.push(dir)
  const scriptPath = join(dir, 'scripts', 'build-muscle-seed.mjs')
  const datasetPath = join(dir, 'scripts', 'data', 'free-exercise-db.trim.json')
  const exercisesPath = join(dir, 'src', 'data', 'seed', 'exercises.ts')
  mkdirSync(dirname(datasetPath), { recursive: true })
  mkdirSync(dirname(exercisesPath), { recursive: true })
  writeFileSync(scriptPath, readFileSync(join(root, 'scripts', 'build-muscle-seed.mjs'), 'utf8'))

  const aliasExercises = aliases.map(([muscle], index) => ({
    id: `Alias_${index}`,
    p: [muscle],
    s: [],
  }))
  const exercises = [
    { id: 'Alias_Collision', p: ['abductors'], s: ['glutes'] },
    { id: 'Unsupported_Token', p: ['not-in-map'], s: [] },
    { id: 'Near_Match', p: ['chest'], s: [] },
    ...aliasExercises,
  ]
  writeFileSync(
    datasetPath,
    JSON.stringify({ meta: { entries: exercises.length }, exercises }),
  )

  const seedExercises = [
    { id: 9001, name: 'Alias collision', externalId: 'Alias_Collision' },
    { id: 9002, name: 'Unsupported token', externalId: 'Unsupported_Token' },
    { id: 9003, name: 'Near match', externalId: 'NearMatch' },
    ...aliases.map(([,], index) => ({
      id: 9100 + index,
      name: `Alias ${index}`,
      externalId: `Alias_${index}`,
    })),
  ]
  writeFileSync(
    exercisesPath,
    `export const seedExercises = [\n${seedExercises
      .map(
        (exercise) =>
          `  { id: ${exercise.id}, name: ${JSON.stringify(exercise.name)}, externalId: ${JSON.stringify(exercise.externalId)} },`,
      )
      .join('\n')}\n]`,
  )
  return { dir, scriptPath }
}

const runGenerator = (dir: string, scriptPath: string) => {
  const outputPath = join(dir, 'out', 'muscleSeed.ts')
  const log = execFileSync(process.execPath, [scriptPath, '--out', outputPath], {
    cwd: dir,
    encoding: 'utf8',
  })
  return { generated: readFileSync(outputPath, 'utf8'), log }
}

const runRepositoryGenerator = () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymlab-muscle-seed-current-'))
  fixtures.push(dir)
  const outputPath = join(dir, 'muscleSeed.ts')
  const log = execFileSync(
    process.execPath,
    [join(root, 'scripts', 'build-muscle-seed.mjs'), '--out', outputPath],
    { cwd: root, encoding: 'utf8' },
  )
  return { generated: readFileSync(outputPath, 'utf8'), log }
}

afterEach(() => {
  for (const path of fixtures.splice(0)) rmSync(path, { recursive: true, force: true })
})

describe('build-muscle-seed', () => {
  it('reproduces the checked-in seed from the versioned dataset', () => {
    expect(runRepositoryGenerator().generated).toBe(
      readFileSync(join(root, 'src', 'data', 'seed', 'muscles', 'muscleSeed.ts'), 'utf8'),
    )
  })

  it('mantiene los 464 compuestos de la revisión F157.2', () => {
    expect(runRepositoryGenerator().log).toMatch(/compuestos a revisar\s+464/)
  })

  it('joins exact externalIds only and is reproducible for identical input', () => {
    const { dir, scriptPath } = makeFixture()
    const first = runGenerator(dir, scriptPath)
    const second = runGenerator(dir, scriptPath)

    expect(first.log).toMatch(/matcheados\s+19/)
    expect(first.log).toMatch(/sin match\s+1/)
    expect(first.generated).not.toContain('9003:')
    expect(second.generated).toBe(first.generated)
  })

  it('maps every supported alias, deduplicates collisions, and reports unknown tokens', () => {
    const { dir, scriptPath } = makeFixture()
    const { generated, log } = runGenerator(dir, scriptPath)

    expect(generated).toContain("9001: { p: ['gluteal'], s: [] }")
    expect(generated).toContain("9002: { p: [], s: [] }")
    expect(generated).not.toContain('not-in-map')
    expect(log).toContain('vocabulario descartado: {"not-in-map":1}')

    for (const [index, [, slug]] of aliases.entries()) {
      const expected = slug
        ? `${9100 + index}: { p: ['${slug}'], s: [] }`
        : `${9100 + index}: { p: [], s: [] }`
      expect(generated).toContain(expected)
    }
  })
})
