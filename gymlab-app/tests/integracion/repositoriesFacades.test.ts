// Propósito: El barrel global de repositorios desaparece y la capa fuera de data/ solo consume fachadas, nunca Dexie directo.
// Cubre: Fase 160 Ola 2 (T3/S3, 07c H5)
import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const SRC = path.join(APP, 'src')
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'coverage', '__tests__', '__mocks__', 'assets'])
const isCode = (file: string): boolean =>
  /\.(ts|tsx)$/.test(file) && !/\.d\.ts$/.test(file) && !/\.(test|spec)\./.test(file)

const walk = (dir: string, out: string[] = []): string[] => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (isCode(full)) out.push(full)
  }
  return out
}

const rel = (file: string): string => path.relative(SRC, file).replaceAll('\\', '/')
const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const specifiersOf = (source: string): string[] => {
  const code = stripComments(source)
  const specs = new Set<string>()
  const patterns = [
    /(?:^|\n)\s*import\s+(?:type\s+)?(?:[^;]*?\s+from\s*)?['"]([^'"]+)['"]/g,
    /(?:^|\n)\s*export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]
  for (const re of patterns) {
    let match: RegExpExecArray | null
    while ((match = re.exec(code)) !== null) if (match[1]) specs.add(match[1])
  }
  return [...specs]
}

// Mismo cálculo que scripts/architecture-audit.mjs (sin regresiones), acotado a las
// dos métricas que prueba este archivo: recorrer src/ es mucho más barato que
// levantar el proceso completo de la auditoría en medio de la suite.
const facadeMetrics = (): { repositoriesBarrelImporters: number; repositoriesDexieOutsideData: number } => {
  const files = walk(SRC)
  const fileSet = new Set(files.map((file) => path.resolve(file)))
  const resolveInternal = (spec: string, from: string): string | null => {
    let base: string
    if (spec.startsWith('@/')) base = path.join(SRC, spec.slice(2))
    else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec)
    else return null
    const candidates = [base]
    if (base.endsWith('.js')) candidates.push(base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx')
    candidates.push(base + '.ts', base + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx'))
    for (const candidate of candidates) {
      const abs = path.resolve(candidate)
      if (fileSet.has(abs)) return abs
    }
    return null
  }
  const barrelImporters = new Set<string>()
  const dexieOutsideData = new Set<string>()
  for (const file of files) {
    const from = rel(file)
    for (const spec of specifiersOf(readFileSync(file, 'utf8'))) {
      const target = resolveInternal(spec, file)
      if (!target) continue
      const to = rel(target)
      if (/^data\/repositories\/index\.tsx?$/.test(to)) barrelImporters.add(from)
      if (to.startsWith('data/repositories/dexie/') && !from.startsWith('data/')) {
        dexieOutsideData.add(from)
      }
    }
  }
  return {
    repositoriesBarrelImporters: barrelImporters.size,
    repositoriesDexieOutsideData: dexieOutsideData.size,
  }
}

describe('Fase 160 Ola 2 — fachadas de repositorios (07c H5)', () => {
  it('el barrel global data/repositories/index.ts no existe', () => {
    expect(existsSync(path.join(APP, 'src/data/repositories/index.ts'))).toBe(false)
  })

  it('la auditoría no registra imports del barrel ni de dexie fuera de data/', () => {
    const metrics = facadeMetrics()
    expect(metrics.repositoriesBarrelImporters).toBe(0)
    expect(metrics.repositoriesDexieOutsideData).toBe(0)
  })
})
