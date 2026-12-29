/// <reference types="node" />
// Propósito: todo campo de formulario tiene un nombre que el lector de pantalla puede decir (un placeholder no cuenta: desaparece al escribir).
// Cubre: F160.F · Ejecutar: npm test -- formFieldNames
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSync } from 'vite'

const SRC = fileURLToPath(new URL('../../src', import.meta.url))
const FIELDS = new Set(['input', 'select', 'textarea', 'DecimalInput'])
const NAMING = new Set(['aria-label', 'aria-labelledby', 'ariaLabel', 'id'])

const tsxFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return tsxFiles(full)
    return entry.name.endsWith('.tsx') ? [full] : []
  })

interface AstNode {
  type: string
  start: number
  [key: string]: unknown
}

const isNode = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && typeof (value as AstNode).type === 'string'

const tagOf = (opening: AstNode): string => String((opening.name as AstNode).name ?? '')

const unnamedFields = (file: string): string[] => {
  const code = readFileSync(file, 'utf8')
  const found: string[] = []
  const visit = (node: AstNode, insideLabel: boolean): void => {
    const inLabel =
      insideLabel ||
      (node.type === 'JSXElement' && tagOf(node.openingElement as AstNode) === 'label')
    if (node.type === 'JSXOpeningElement' && FIELDS.has(tagOf(node))) {
      const named = (node.attributes as AstNode[]).some((attr) => {
        if (attr.type === 'JSXSpreadAttribute') return true
        const name = String((attr.name as AstNode).name)
        const value = String((attr.value as AstNode | null)?.value ?? '')
        // Los ocultos los abre un botón con su propio nombre.
        return (
          NAMING.has(name) ||
          // DecimalInput no expone `id`: algunos lo asignan al <input> real para su <label>.
          (name === 'inputRef' && /\.id = id/.test(code.slice(attr.start, attr.end as number))) ||
          name === 'hidden' ||
          (name === 'type' && value === 'hidden') ||
          (name === 'className' && /(^|\s)hidden(\s|$)/.test(value))
        )
      })
      if (!named && !inLabel) {
        const line = code.slice(0, node.start).split('\n').length
        found.push(`${path.relative(SRC, file).replaceAll('\\', '/')}:${line}`)
      }
    }
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (isNode(child)) visit(child, inLabel)
      }
    }
  }
  visit(parseSync(file, code).program as unknown as AstNode, false)
  return found
}

describe('campos de formulario', () => {
  it('la revisión encuentra los campos de la app (control)', () => {
    const fields = tsxFiles(SRC).filter((file) => /<(input|select|textarea|DecimalInput)\b/.test(readFileSync(file, 'utf8')))
    expect(fields.length).toBeGreaterThan(10)
  })

  it('todos tienen nombre accesible', () => {
    expect(tsxFiles(SRC).flatMap(unnamedFields)).toEqual([])
  })
})
