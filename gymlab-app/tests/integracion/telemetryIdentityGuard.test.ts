// Propósito: La telemetría es pseudónima por dispositivo.
// Cubre: F148.9 (C10)
// F148.9 (C10): la telemetría es pseudónima por dispositivo. Nadie vincula el uso a una
// identidad: este test falla si aparece una llamada a `identify` o `alias` en src/.
// Reabrirlo exige un análisis concreto, su consentimiento y actualizar Data safety (F126).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : []
  })

describe('telemetría pseudónima (C10)', () => {
  it('ningún archivo de src/ llama a identify() ni alias()', () => {
    const src = join(process.cwd(), 'src')
    const offenders = walk(src).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => /\.(identify|alias)\s*\(/.test(line))
        .map(({ i }) => `${relative(src, file)}:${i + 1}`),
    )
    expect(offenders).toEqual([])
  })
})
