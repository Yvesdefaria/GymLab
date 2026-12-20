// Propósito: La app habla de «tú» (decisión del usuario 2026-12-12 al alinear los textos de la copia previa).
// Cubre: use tú consistently across Spanish copy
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

// Formas verbales de voseo frecuentes (presente e imperativo) y el pronombre «vos».
// Los límites usan letras Unicode: con `\b` sin la bandera `u`, una palabra que termina
// en vocal acentuada («registrá») nunca coincidía y el guardián no veía casi ningún
// imperativo.
const VOSEO =
  /(?<!\p{L})(podés|tenés|querés|sabés|hacés|necesitás|decidís|elegís|elegí|probá|usá|hacé|mirá|tocá|guardá|liberá|reintentá|empezá|escribí|registrá|activá|iniciá|exportá|descargá|seguí|volvé|andá|poné|decí|sumá|conectá|agregá|cargá|completá|buscá|cambiá|confirmá|revisá|contá|creá|vos)(?!\p{L})/iu

// Líneas que son comentarios de código, no texto visible.
const isComment = (line: string) => /^\s*(\/\/|\*|\/\*)/.test(line)

describe('registro del español', () => {
  it('el patrón detecta voseo con tilde final y respeta los límites de palabra', () => {
    for (const text of ['Registrá pasos', 'sumá series', 'la decidís vos', 'Activá el widget']) {
      expect(VOSEO.test(text), text).toBe(true)
    }
    for (const text of ['Registra pasos', 'suma series', 'la decides tú', 'Está activo', 'vosotros']) {
      expect(VOSEO.test(text), text).toBe(false)
    }
  })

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
