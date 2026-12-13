// La app habla de «tú» (decisión del usuario 2026-12-12 al alinear los textos de la copia
// previa). Este test falla si aparece voseo en los textos en español o en el catálogo.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx|json)$/.test(name) ? [path] : []
  })

// Formas verbales de voseo frecuentes (presente e imperativo).
const VOSEO =
  /\b(podés|tenés|querés|sabés|hacés|necesitás|elegí|probá|usá|hacé|mirá|tocá|guardá|liberá|reintentá|empezá|escribí|registrá|activá|iniciá|exportá|descargá|seguí|volvé|andá|poné|decí)\b/i

// Líneas que son comentarios de código, no texto visible.
const isComment = (line: string) => /^\s*(\/\/|\*|\/\*)/.test(line)

describe('registro del español', () => {
  it('ningún texto en español ni del catálogo usa voseo', () => {
    const root = join(process.cwd(), 'src')
    const files = [...walk(join(root, 'i18n/locales/es')), ...walk(join(root, 'data/seed'))]
    const offenders = files.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => !isComment(line) && VOSEO.test(line))
        .map(({ line, i }) => `${relative(root, file)}:${i + 1}: ${line.match(VOSEO)?.[0]}`),
    )
    expect(offenders).toEqual([])
  })
})
