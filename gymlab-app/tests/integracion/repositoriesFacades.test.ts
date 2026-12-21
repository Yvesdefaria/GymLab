// Propósito: El barrel global de repositorios desaparece y la capa fuera de data/ solo consume fachadas, nunca Dexie directo.
// Cubre: Fase 160 Ola 2 (T3/S3, 07c H5)
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const AUDIT = path.join(APP, 'scripts/architecture-audit.mjs')

const auditMetrics = (): Record<string, number> => {
  const output = execFileSync(process.execPath, [AUDIT, '--json'], {
    cwd: APP,
    encoding: 'utf8',
  })
  return (JSON.parse(output) as { metrics: Record<string, number> }).metrics
}

describe('Fase 160 Ola 2 — fachadas de repositorios (07c H5)', () => {
  it('el barrel global data/repositories/index.ts no existe', () => {
    expect(existsSync(path.join(APP, 'src/data/repositories/index.ts'))).toBe(false)
  })

  it('la auditoría no registra imports del barrel ni de dexie fuera de data/', () => {
    const metrics = auditMetrics()
    expect(metrics.repositoriesBarrelImporters).toBe(0)
    expect(metrics.repositoriesDexieOutsideData).toBe(0)
  })
})
