/// <reference types="node" />
// Propósito: T1 (S2, S6 · L2) — tras npm run build, dist/index.html, el chunk de entrada y los modulepreload no contienen el cliente de Supabase (host del proyecto ni SDK @supabase), /auth/v1 ni gotrue; solo un chunk diferido (lazy) puede contenerlos (cuentas dormidas con el interruptor apagado).
// Cubre: F148.4 T1 (S2, S6, L2) · Ejecutar: npm run build && npx vitest run tests/integracion/accountsDormantBuild.test.ts
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const DIST = path.join(APP, 'dist')
const TEXT_EXT = /\.(?:js|mjs|cjs|css|html|json|webmanifest|txt|map)$/i

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })

const buildFiles = (): string[] =>
  existsSync(DIST) ? walk(DIST).filter((file) => TEXT_EXT.test(file)) : []

const rel = (file: string): string => path.relative(DIST, file).replace(/\\/g, '/')

// F148.4 T1 (L2): el SDK puede vivir en un chunk diferido; la entrada, el HTML y la
// precarga (modulepreload) no deben traerlo. Se leen las mismas referencias que el
// navegador carga al abrir la app.
const entryAndPreloadFiles = (): { html: string; files: string[] } => {
  const htmlPath = path.join(DIST, 'index.html')
  expect(existsSync(htmlPath), 'dist/ no tiene index.html; corre npm run build').toBe(true)
  const html = readFileSync(htmlPath, 'utf8')
  const refs = [
    ...[...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g)].map((m) => m[1]),
  ]
  const files = [...new Set(refs)]
    .map((ref) => path.join(DIST, ref.replace(/^\.?\//, '')))
    .filter((file) => existsSync(file))
  expect(files.length, 'index.html no declara entry ni modulepreload').toBeGreaterThan(0)
  return { html, files }
}

const hitsIn = (files: string[], tokens: string[]): string[] =>
  tokens.flatMap((token) =>
    files
      .filter((file) => readFileSync(file, 'utf8').toLowerCase().includes(token))
      .map((file) => `${rel(file)} → ${token}`),
  )

describe.runIf(existsSync(DIST))('F148.4 T1 · bundle sin Supabase en entrada ni precarga', () => {
  it('index.html, el chunk de entrada y los modulepreload no contienen un cliente de Supabase (host ni SDK)', () => {
    const { html, files } = entryAndPreloadFiles()
    const tokens = ['supabase.co', '@supabase/', 'supabase-js']
    const htmlHits = tokens
      .filter((token) => html.toLowerCase().includes(token))
      .map((token) => `index.html → ${token}`)
    const hits = [...htmlHits, ...hitsIn(files, tokens)]
    expect(
      hits,
      `F148: la entrada/precarga publicada no debe traer un cliente de Supabase (solo se permite en chunks diferidos): ${hits.join('; ')}`,
    ).toEqual([])
  })

  it('index.html, la entrada y los modulepreload no contienen /auth/v1 ni gotrue (solo permitidos en el chunk diferido del SDK)', () => {
    const { html, files } = entryAndPreloadFiles()
    const tokens = ['/auth/v1', 'gotrue']
    const htmlHits = tokens
      .filter((token) => html.toLowerCase().includes(token))
      .map((token) => `index.html → ${token}`)
    const hits = [...htmlHits, ...hitsIn(files, tokens)]
    expect(
      hits,
      `F148: la entrada/precarga publicada no debe traer auth de Supabase (solo se permite en chunks diferidos): ${hits.join('; ')}`,
    ).toEqual([])
  })

  // El SDK de Sentry (@sentry/react) trae su integración de terceros `supabaseIntegration`
  // (`auto.db.supabase`) en un chunk diferido: no es un cliente de GymLab. El contrato
  // ahora admite marcas de Supabase dentro de chunks diferidos (como el del SDK lazy de
  // authRepo), pero nunca en index.html, el entry ni los modulepreload.
  it('index.html, la entrada y los modulepreload no contienen el plugin de almacenamiento seguro (solo chunk diferido)', () => {
    const { html, files } = entryAndPreloadFiles()
    const tokens = ['capacitor-secure-storage', '@aparajita']
    const htmlHits = tokens
      .filter((token) => html.toLowerCase().includes(token))
      .map((token) => `index.html → ${token}`)
    const hits = [...htmlHits, ...hitsIn(files, tokens)]
    expect(
      hits,
      `F148.4 T3: la entrada/precarga publicada no debe traer el plugin de almacenamiento seguro: ${hits.join('; ')}`,
    ).toEqual([])
  })

  it('el build tiene chunks diferidos además de la entrada (donde puede vivir el SDK lazy)', () => {
    const { files } = entryAndPreloadFiles()
    const entrySet = new Set(files.map((file) => path.resolve(file)))
    const lazy = buildFiles().filter(
      (file) => /\.m?js$/i.test(file) && !entrySet.has(path.resolve(file)),
    )
    expect(lazy.length).toBeGreaterThan(0)
  })
})
